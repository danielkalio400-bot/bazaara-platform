import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { resolve } from 'node:path';
import { Prisma } from '@bazaara/db';
import { FREE_QUOTA_BYTES, INTENT_LIFETIME_MS } from '../bcloud/policy.js';
import { storageIsConfigured, storeEncryptedObject, verifyUpload, readStoredObject, deleteStoredObject } from '../bcloud/object-store.js';
import { db, bad } from './bchat-store.js';

export const MAX_RECOVERY_BYTES = 80 * 1024 * 1024;
function objectId(exportId: string) {
  const hash = createHash('sha256').update('bchat-cloud|' + exportId).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}
async function ownedObject(userId: string, id: string) {
  const object = await db.bCloudObject.findFirst({ where: { id, category: 'BACKUP', account: { userId } } });
  if (!object) throw bad('This BCloud recovery file is unavailable', 404);
  return object;
}
export async function openCloudRecovery(userId: string, id: string) {
  const object = await ownedObject(userId, id);
  const result = await readStoredObject(object.storageKey, object.bucket);
  if (!result.Body || result.ContentLength !== Number(object.sizeBytes)) throw bad('BCloud recovery file is unavailable', 502);
  return { body: result.Body, bytes: Number(object.sizeBytes) };
}
export async function verifyCloudRecovery(userId: string, id: string, bytes: number, sha256: string) {
  const object = await ownedObject(userId, id);
  const head = await verifyUpload(object.storageKey, object.bucket);
  if (Number(object.sizeBytes) !== bytes || head.ContentLength !== bytes || head.Metadata?.sha256 !== sha256) {
    throw bad('The BCloud recovery file failed its integrity check', 409);
  }
}
export async function saveCloudRecovery(input: { userId: string; exportId: string; assetId: string; bytes: number; sha256: string }) {
  if (!storageIsConfigured()) throw bad('Connect BCloud object storage before saving cloud recovery points', 503);
  if (!/^bcfile_[a-f0-9-]{36}$/.test(input.assetId) || !/^[a-f0-9]{64}$/.test(input.sha256) || input.bytes < 1 || input.bytes > MAX_RECOVERY_BYTES) throw bad('Invalid encrypted recovery file');
  const id = objectId(input.exportId), key = `bazid/${input.userId}/bchat-recovery/${id}`;
  const fileName = `BChat-recovery-${id}.encrypted`, bytes = BigInt(input.bytes);
  const reservation = await db.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${input.userId + '|bcloud-recovery'}))`;
    const account = await tx.bCloudAccount.upsert({ where: { userId: input.userId }, update: {}, create: { userId: input.userId, tier: 'FREE', quotaBytes: FREE_QUOTA_BYTES } });
    const existing = await tx.bCloudObject.findUnique({ where: { id } });
    if (existing) {
      if (existing.accountId !== account.id) throw bad('Recovery owner mismatch', 403);
      return { accountId: account.id, existing: true };
    }
    const previous = await tx.bCloudUpload.findUnique({ where: { id } });
    if (previous?.status === 'PENDING' && previous.expiresAt > new Date()) throw bad('This recovery point is already saving. Retry shortly.', 409);
    if (previous?.status === 'PENDING') {
      const expired = await tx.bCloudUpload.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'EXPIRED' } });
      if (expired.count) await tx.bCloudAccount.update({ where: { id: account.id }, data: { reservedBytes: { decrement: previous.sizeBytes } } });
    }
    const reserved = await tx.$executeRaw`UPDATE "BCloudAccount" SET "reservedBytes"="reservedBytes"+${bytes}, "updatedAt"=NOW() WHERE id=${account.id} AND "usedBytes"+"reservedBytes"+${bytes}<="quotaBytes"`;
    if (reserved !== 1) throw bad('Not enough BCloud storage for this recovery point', 409);
    const data = { accountId: account.id, storageKey: key, fileName, contentType: 'application/octet-stream', category: 'BACKUP', sizeBytes: bytes, status: 'PENDING', expiresAt: new Date(Date.now() + INTENT_LIFETIME_MS) };
    await tx.bCloudUpload.upsert({ where: { id }, create: { id, ...data }, update: data });
    return { accountId: account.id, existing: false };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  if (reservation.existing) { await verifyCloudRecovery(input.userId, id, input.bytes, input.sha256); return id; }
  try {
    const file = resolve(process.env.BCHAT_UPLOAD_DIR ?? 'data/bchat-uploads', input.assetId);
    const stream = createReadStream(file);
    let bucket: string;
    try { bucket = await storeEncryptedObject(key, stream, input.bytes, input.sha256); }
    finally { stream.destroy(); }
    const head = await verifyUpload(key, bucket);
    if (head.ContentLength !== input.bytes || head.Metadata?.sha256 !== input.sha256) throw bad('BCloud did not verify the encrypted recovery file', 502);
    await db.$transaction(async tx => {
      const claimed = await tx.bCloudUpload.updateMany({ where: { id, status: 'PENDING', expiresAt: { gt: new Date() } }, data: { status: 'COMPLETE' } });
      if (claimed.count !== 1) throw bad('The cloud reservation expired. Start the backup again.', 409);
      await tx.bCloudObject.create({ data: { id, accountId: reservation.accountId, storageKey: key, bucket, fileName, contentType: 'application/octet-stream', category: 'BACKUP', sizeBytes: bytes } });
      await tx.bCloudAccount.update({ where: { id: reservation.accountId }, data: { reservedBytes: { decrement: bytes }, usedBytes: { increment: bytes } } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return id;
  } catch (cause) {
    // A lost commit response must never delete a successfully committed object.
    const committed = await db.bCloudObject.findUnique({ where: { id } });
    if (committed) { await verifyCloudRecovery(input.userId, id, input.bytes, input.sha256); return id; }
    try {
      await deleteStoredObject(key);
      await db.$transaction(async tx => {
        const failed = await tx.bCloudUpload.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'FAILED' } });
        if (failed.count) await tx.bCloudAccount.update({ where: { id: reservation.accountId }, data: { reservedBytes: { decrement: bytes } } });
      });
    } catch { /* Keep the reservation when storage state is uncertain; normal expiry can retry. */ }
    throw cause;
  }
}
export async function deleteCloudRecovery(userId: string, id: string) {
  const object = await db.bCloudObject.findFirst({ where: { id, category: 'BACKUP', account: { userId } } });
  if (!object) return;
  await deleteStoredObject(object.storageKey, object.bucket);
  await db.$transaction(async tx => {
    const removed = await tx.bCloudObject.deleteMany({ where: { id, accountId: object.accountId } });
    if (removed.count) await tx.bCloudAccount.update({ where: { id: object.accountId }, data: { usedBytes: { decrement: object.sizeBytes } } });
  });
}

