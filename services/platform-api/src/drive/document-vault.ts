import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { db } from '@bazaara/db';
import { EXPIRING_DOCUMENTS, VEHICLE_PHOTO_KINDS, requiredEvidence } from '@bazaara/contracts';
import { requireAuth } from '../auth.js';
import { assertCredentialProofCurrent, requireCredentialProof } from '../identity/security-factors.js';
import { AppError } from '../errors.js';
import { requireDriveDriverScope } from './access.js';
import { driveTransaction } from './transactions.js';

const prefix = '/v1/drive/driver/verification/vault';
const derive = promisify(scrypt);
const pinInput = z.object({ pin: z.string().regex(/^\d{6}$/, 'Enter a six-digit passcode.') }).strict();
const tokenInput = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/) }).strict();
const rate = { rateLimit: { max: 12, timeWindow: '10 minutes' } };
const closed = () => new AppError('FORBIDDEN', 'Unlock My Documents to continue.', 403);
const availableKinds = new Set<string>([
  ...EXPIRING_DOCUMENTS, ...VEHICLE_PHOTO_KINDS, 'DRIVER_LICENCE_BACK',
  'VEHICLE_REGISTRATION', 'OWNERSHIP_PROOF', 'OWNERSHIP_REVERSE', 'VEHICLE_USE_AUTHORIZATION',
]);
export const vaultDocumentKind = (kind: string) => availableKinds.has(kind);
const reviewWhenApproved = new Set(['DRIVER_LICENCE_BACK', 'OWNERSHIP_REVERSE', 'VEHICLE_USE_AUTHORIZATION']);
const revoked = { unlockHash: null, unlockSessionId: null, unlockUntil: null };
const digest = (token: string) => createHash('sha256').update(token).digest('hex');

async function hashPin(pin: string, salt: string) {
  const key = process.env.DRIVE_DOCUMENT_VAULT_KEY;
  if (!key || Buffer.byteLength(key) < 32) {
    throw new AppError('CONFIGURATION_REQUIRED', 'My Documents is awaiting secure passcode configuration.', 503);
  }
  const input = createHmac('sha256', key).update('drive-document-vault:v1:').update(pin).digest();
  return (await derive(input, Buffer.from(salt, 'hex'), 32)) as Buffer;
}

async function driver(req: FastifyRequest) {
  const actor = await requireAuth(req);
  requireDriveDriverScope(actor);
  return actor;
}

type ReadDocuments = {
  evidence: (userId: string, id: string) => Promise<unknown>;
  historical: (userId: string, caseId: string, kind: string, assetId: string) => Promise<unknown>;
};
const unavailable = () => new AppError('NOT_FOUND', 'Document unavailable.', 404);
function caseReference(metadata: unknown) {
  return z.object({ verificationCaseId: z.string().regex(/^[a-zA-Z0-9_-]+$/).max(120) }).safeParse(metadata);
}

export function registerDocumentVault(app: FastifyInstance, read: ReadDocuments) {
  async function unlocked(req: FastifyRequest, token: string) {
    const actor = await driver(req);
    const hash = digest(token);
    const vault = await db.driveDocumentVault.findFirst({ where: {
      userId: actor.userId, unlockSessionId: actor.sessionId, unlockUntil: { gt: new Date() },
    }});
    if (!vault?.unlockHash || !timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(vault.unlockHash, 'hex'))) throw closed();
    return actor;
  }

  app.get(prefix, async req => {
    const actor = await driver(req);
    const vault = await db.driveDocumentVault.findUnique({ where: { userId: actor.userId }, select: { userId: true } });
    return { enrolled: Boolean(vault), configured: Buffer.byteLength(process.env.DRIVE_DOCUMENT_VAULT_KEY || '') >= 32 };
  });
  app.post(prefix + '/setup', { config: rate }, async req => {
    const actor = await driver(req);
    const { pin } = pinInput.parse(req.body);
    const salt = randomBytes(16).toString('hex');
    const hash = (await hashPin(pin, salt)).toString('hex');
    const enrolled = await db.driveDocumentVault.createMany({
      data: { userId: actor.userId, pinSalt: salt, pinHash: hash }, skipDuplicates: true,
    });
    if (!enrolled.count) throw new AppError('CONFLICT', 'A passcode already exists. Unlock My Documents or use recovery.', 409);
    return { enrolled: true };
  });
  app.post(prefix + '/reset', { config: rate }, async req => {
    const actor = await driver(req);
    if (actor.channel !== 'WEB') throw new AppError('FORBIDDEN', 'Use the BazID Security Center to reset your vault passcode.', 403);
    const { pin, currentPassword, totpCode } = pinInput.extend({
      currentPassword: z.string().min(1).max(256), totpCode: z.string().regex(/^\d{6}$/).optional(),
    }).parse(req.body);
    const vault = await db.driveDocumentVault.findUnique({ where: { userId: actor.userId }, select: { userId: true } });
    if (!vault) throw new AppError('NOT_FOUND', 'Set up My Documents in the Drive driver app first.', 404);
    const proof = await requireCredentialProof(actor.userId, currentPassword, totpCode);
    const salt = randomBytes(16).toString('hex');
    const hash = (await hashPin(pin, salt)).toString('hex');
    await driveTransaction(async tx => {
      await assertCredentialProofCurrent(tx, actor.userId, proof);
      await tx.driveDocumentVault.update({ where: { userId: actor.userId }, data: {
        pinSalt: salt, pinHash: hash, failedAttempts: 0, blockedUntil: null, ...revoked,
      }});
      await tx.auditLog.create({ data: {
        actorUserId: actor.userId, action: 'drive.vault.passcode_reset', resourceType: 'DriveDocumentVault',
        resourceId: actor.userId, requestId: req.id,
      }});
    });
    return { enrolled: true };
  });
  app.post(prefix + '/unlock', { config: rate }, async req => {
    const actor = await driver(req);
    const { pin } = pinInput.parse(req.body);
    const token = randomBytes(32).toString('hex');
    const result = await driveTransaction(async tx => {
      const vault = await tx.driveDocumentVault.findUnique({ where: { userId: actor.userId } });
      if (!vault) return 'INVALID';
      if (vault.blockedUntil && vault.blockedUntil > new Date()) return 'BLOCKED';
      const actual = await hashPin(pin, vault.pinSalt);
      if (!timingSafeEqual(actual, Buffer.from(vault.pinHash, 'hex'))) {
        const attempts = (vault.blockedUntil ? 0 : vault.failedAttempts) + 1;
        const blocked = attempts >= 5;
        await tx.driveDocumentVault.update({ where: { userId: actor.userId }, data: {
          failedAttempts: attempts, blockedUntil: blocked ? new Date(Date.now() + 15 * 60_000) : null,
          ...(blocked ? revoked : {}),
        }});
        return blocked ? 'BLOCKED' : 'INVALID';
      }
      const expiresAt = new Date(Date.now() + 3 * 60_000);
      await tx.driveDocumentVault.update({ where: { userId: actor.userId }, data: {
        failedAttempts: 0, blockedUntil: null, unlockHash: digest(token), unlockSessionId: actor.sessionId, unlockUntil: expiresAt,
      }});
      return { token, expiresAt: expiresAt.toISOString() };
    });
    if (result === 'BLOCKED') throw new AppError('RATE_LIMITED', 'My Documents is locked for 15 minutes after repeated incorrect attempts.', 429);
    if (result === 'INVALID') throw new AppError('FORBIDDEN', 'The vault passcode did not match.', 403);
    return result;
  });
  app.post(prefix + '/lock', async req => {
    const actor = await driver(req);
    const { token } = tokenInput.parse(req.body);
    await db.driveDocumentVault.updateMany({ where: {
      userId: actor.userId, unlockSessionId: actor.sessionId, unlockHash: digest(token),
    }, data: revoked });
    return { locked: true };
  });
  app.post(prefix + '/documents', async req => {
    const { token } = tokenInput.parse(req.body);
    const actor = await unlocked(req, token);
    const row = await db.driveVerificationCase.findUnique({ where: { userId: actor.userId }, include: { evidence: true } });
    const required = new Set<string>(row ? requiredEvidence(row.identityType) : []);
    const current = (row?.evidence ?? []).filter(item => availableKinds.has(item.kind)).map(item => {
      const expired = Boolean(item.expiresAt && item.expiresAt <= new Date());
      const verified = row?.status === 'APPROVED' && (required.has(item.kind) || reviewWhenApproved.has(item.kind));
      return {
        id: item.id, kind: item.kind, expiresAt: verified ? item.expiresAt?.toISOString() ?? null : null,
        status: verified ? expired ? 'EXPIRED' : 'VERIFIED' : 'AWAITING_REVIEW',
      };
    });
    const records = await db.driveDriverDocument.findMany({
      where: { driverProfile: { userId: actor.userId }, type: { in: [...EXPIRING_DOCUMENTS] },
        status: { in: ['APPROVED', 'SUPERSEDED'] }, assetId: { not: null } },
      orderBy: { createdAt: 'desc' }, take: 50,
    });
    const currentAssets = new Set((row?.status === 'APPROVED' ? row.evidence : []).map(item => item.assetId));
    const history = records.filter(record => record.assetId && !currentAssets.has(record.assetId) && caseReference(record.metadata).success);
    return { documents: [...current, ...history.map(record => ({
      id: 'record-' + record.id, kind: record.type, expiresAt: record.expiresAt?.toISOString() ?? null,
      status: record.status === 'SUPERSEDED' ? 'SUPERSEDED' : record.expiresAt && record.expiresAt <= new Date() ? 'EXPIRED' : 'VERIFIED',
    }))] };
  });
  app.post(prefix + '/document', async req => {
    const { token, id } = tokenInput.extend({ id: z.string().min(1).max(120) }).parse(req.body);
    const actor = await unlocked(req, token);
    let document: unknown;
    const historical = id.startsWith('record-');
    if (historical) {
      const record = await db.driveDriverDocument.findFirst({ where: {
        id: id.slice('record-'.length), driverProfile: { userId: actor.userId }, type: { in: [...EXPIRING_DOCUMENTS] },
        status: { in: ['APPROVED', 'SUPERSEDED'] },
      }});
      const link = caseReference(record?.metadata);
      if (!record?.assetId || !link.success) throw unavailable();
      document = await read.historical(actor.userId, link.data.verificationCaseId, record.type, record.assetId);
    } else {
      const row = await db.driveVerificationEvidence.findFirst({
        where: { id, kind: { in: [...availableKinds] }, case: { userId: actor.userId } }, select: { id: true },
      });
      if (!row) throw unavailable();
      document = await read.evidence(actor.userId, row.id);
    }
    await unlocked(req, token);
    await db.auditLog.create({ data: {
      actorUserId: actor.userId, action: 'drive.vault.document_opened',
      resourceType: historical ? 'DriveDriverDocument' : 'DriveVerificationEvidence',
      resourceId: historical ? id.slice('record-'.length) : id, requestId: req.id,
    }});
    return document;
  });
}
