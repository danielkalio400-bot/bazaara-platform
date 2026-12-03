import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { db } from '@bazaara/db';
import { requireAuth } from '../auth.js';
import { requirePermission } from '../authorization.js';
import { requireDriveDriverScope } from './access.js';
import { env } from '../config.js';
import { AppError } from '../errors.js';
import { driveCommand } from './finance.js';

const base = '/v1/admin/drive/recognition';
const driverBase = '/v1/drive/driver/recognition';
const identifier = z.string().min(1).max(100);
const reason = z.string().trim().min(10).max(2000);
const version = z.number().int().positive();
const key = (req: FastifyRequest) => z.string().min(8).max(120).parse(req.headers['idempotency-key']);
const idFor = (req: FastifyRequest) => z.object({ id: identifier }).parse(req.params).id;
const conflict = () => new AppError('CONFLICT', 'Refresh the programme before continuing.', 409);

async function staff(req: FastifyRequest) {
  const actor = await requirePermission(req, 'operations.mobility.manage');
  await requirePermission(req, 'admin.feature_flags');
  return actor;
}
async function driver(req: FastifyRequest) {
  const actor = await requireAuth(req);
  requireDriveDriverScope(actor);
  const user = await db.user.findUnique({ where: { id: actor.userId }, select: { region: true } });
  if (user?.region !== env.REGION) throw new AppError('FORBIDDEN', 'Open your regional Drive service.', 403);
  return actor;
}

export async function driveRecognitionRoutes(app: FastifyInstance) {
  app.get(base, async req => {
    await staff(req);
    return { programmes: await db.driveRecognitionProgramme.findMany({
      where: { market: env.REGION }, orderBy: { createdAt: 'desc' }, take: 50,
      include: { nominations: { orderBy: { createdAt: 'asc' }, take: 500 } },
    }) };
  });
  app.post(base, async req => {
    const actor = await staff(req);
    const input = z.object({
      year: z.number().int().min(new Date().getFullYear()).max(new Date().getFullYear() + 2),
      title: z.string().trim().min(3).max(120), selectionPolicy: reason, travelTerms: reason,
      hostCity: z.enum(['Lagos', 'Abuja']), reason,
    }).strict().parse(req.body);
    return driveCommand({ actorId: actor.userId, scope: 'drive.recognition.draft', key: key(req), payload: input, execute: async tx => {
      const { reason: note, ...data } = input;
      const programme = await tx.driveRecognitionProgramme.create({ data: { ...data, market: env.REGION, authoredBy: actor.userId } });
      await tx.auditLog.create({ data: { actorUserId: actor.userId, action: 'drive.recognition.drafted',
        resourceType: 'DriveRecognitionProgramme', resourceId: programme.id, requestId: req.id, metadata: { reason: note, market: env.REGION } } });
      return { programme };
    } });
  });
  app.post(base + '/:id/decision', async req => {
    const actor = await staff(req);
    const id = idFor(req);
    const input = z.object({ version, decision: z.enum(['APPROVED', 'WITHDRAWN']), reason }).strict().parse(req.body);
    return driveCommand({ actorId: actor.userId, scope: 'drive.recognition.decision:' + id, key: key(req), payload: input, execute: async tx => {
      const old = await tx.driveRecognitionProgramme.findFirst({ where: { id, market: env.REGION } });
      if (!old || old.version !== input.version) throw conflict();
      if (input.decision === 'APPROVED' && (old.state !== 'DRAFT' || old.authoredBy === actor.userId)) {
        throw new AppError('CONFLICT', 'A different authorized reviewer must approve the selection and travel terms.', 409);
      }
      if (input.decision === 'WITHDRAWN' && old.state !== 'APPROVED') throw conflict();
      const programme = await tx.driveRecognitionProgramme.update({ where: { id }, data: {
        state: input.decision, version: { increment: 1 }, ...(input.decision === 'APPROVED' ? { approvedBy: actor.userId } : {}),
      } });
      await tx.auditLog.create({ data: { actorUserId: actor.userId, action: 'drive.recognition.' + input.decision.toLowerCase(),
        resourceType: 'DriveRecognitionProgramme', resourceId: id, requestId: req.id,
        metadata: { before: old.version, after: programme.version, reason: input.reason, market: env.REGION } } });
      return { programme };
    } });
  });
  app.get(driverBase, async (req, reply) => {
    const actor = await driver(req);
    reply.header('Cache-Control', 'private, no-store');
    const programmes = await db.driveRecognitionProgramme.findMany({ where: { market: env.REGION, approvedBy: { not: null } },
      orderBy: { createdAt: 'desc' }, take: 20, include: { nominations: { where: { driverUserId: actor.userId } } } });
    return { programmes: programmes.map(row => ({
      id: row.id, version: row.version, state: row.state, title: row.title, year: row.year,
      date: row.year + '-09-30', hostCity: row.hostCity, selectionPolicy: row.selectionPolicy,
      travelTerms: row.travelTerms, nomination: row.nominations[0] ?? null,
    })) };
  });
  app.post(driverBase + '/:id/nominate', async req => {
    const actor = await driver(req), id = idFor(req);
    const input = z.object({ version, statement: reason, consent: z.literal(true) }).strict().parse(req.body);
    return driveCommand({ actorId: actor.userId, scope: 'drive.recognition.nominate:' + id, key: key(req), payload: input, execute: async tx => {
      const programme = await tx.driveRecognitionProgramme.findFirst({ where: { id, market: env.REGION, state: 'APPROVED', version: input.version } });
      if (!programme) throw conflict();
      const profile = await tx.driveDriverProfile.findUnique({ where: { userId: actor.userId }, select: { approvalStatus: true } });
      if (profile?.approvalStatus !== 'APPROVED') throw new AppError('FORBIDDEN', 'An approved driver account is required to submit a nomination.', 403);
      const existing = await tx.driveRecognitionNomination.findUnique({ where: { programmeId_driverUserId: { programmeId: id, driverUserId: actor.userId } } });
      if (existing) throw new AppError('CONFLICT', 'Your nomination has already been recorded.', 409);
      const nomination = await tx.driveRecognitionNomination.create({ data: { programmeId: id, driverUserId: actor.userId, statement: input.statement } });
      await tx.auditLog.create({ data: { actorUserId: actor.userId, action: 'drive.recognition.nominated',
        resourceType: 'DriveRecognitionNomination', resourceId: nomination.id, requestId: req.id,
        metadata: { programmeId: id, programmeVersion: input.version, consent: true } } });
      return { nomination };
    } });
  });
  app.post(base + '/nominations/:id/decision', async req => {
    const actor = await staff(req), id = idFor(req);
    const input = z.object({ version, decision: z.enum(['INVITED', 'DECLINED']), reason }).strict().parse(req.body);
    return driveCommand({ actorId: actor.userId, scope: 'drive.recognition.selection:' + id, key: key(req), payload: input, execute: async tx => {
      const row = await tx.driveRecognitionNomination.findFirst({ where: { id, programme: { market: env.REGION, state: 'APPROVED' } } });
      if (!row || row.version !== input.version || row.state !== 'NOMINATED') throw conflict();
      if (row.driverUserId === actor.userId) throw new AppError('FORBIDDEN', 'Another reviewer must assess your nomination.', 403);
      const nomination = await tx.driveRecognitionNomination.update({ where: { id }, data: {
        state: input.decision, version: { increment: 1 }, decisionReason: input.reason, reviewedBy: actor.userId,
      } });
      await tx.auditLog.create({ data: { actorUserId: actor.userId, action: 'drive.recognition.selected',
        resourceType: 'DriveRecognitionNomination', resourceId: id, requestId: req.id,
        metadata: { before: row.state, after: input.decision, reason: input.reason } } });
      return { nomination };
    } });
  });
  app.post(driverBase + '/nominations/:id/respond', async req => {
    const actor = await driver(req), id = idFor(req);
    const input = z.object({ version, decision: z.enum(['ACCEPTED', 'DECLINED']) }).strict().parse(req.body);
    return driveCommand({ actorId: actor.userId, scope: 'drive.recognition.response:' + id, key: key(req), payload: input, execute: async tx => {
      const row = await tx.driveRecognitionNomination.findFirst({ where: { id, driverUserId: actor.userId, programme: { market: env.REGION, state: 'APPROVED' } } });
      if (!row || row.version !== input.version || row.state !== 'INVITED') throw conflict();
      const nomination = await tx.driveRecognitionNomination.update({ where: { id }, data: { state: input.decision, version: { increment: 1 } } });
      await tx.auditLog.create({ data: { actorUserId: actor.userId, action: 'drive.recognition.responded',
        resourceType: 'DriveRecognitionNomination', resourceId: id, requestId: req.id, metadata: { decision: input.decision } } });
      return { nomination };
    } });
  });
}
