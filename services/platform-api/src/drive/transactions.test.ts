import test from 'node:test';
import assert from 'node:assert/strict';
process.env.DATABASE_URL ??= 'postgresql://localhost/drive_test';
const { Prisma } = await import('@bazaara/db');
const { retryDriveTransaction } = await import('./transactions.js');
const { AppError } = await import('../errors.js');
const conflict = (code: string) => new Prisma.PrismaClientKnownRequestError('synthetic database conflict', { code, clientVersion: 'isolated-test' });

test('a transient serialization conflict retries the transaction and returns its committed result', async () => {
  let attempts = 0;
  const result = await retryDriveTransaction(async () => { if (++attempts < 3) throw conflict('P2034'); return 'committed'; });
  assert.equal(result, 'committed'); assert.equal(attempts, 3);
});
test('exhausted serialization/uniqueness conflicts return a retryable 409 instead of an internal error', async () => {
  let attempts = 0;
  await assert.rejects(retryDriveTransaction(async () => { attempts++; throw conflict(attempts % 2 ? 'P2034' : 'P2002'); }), error => error instanceof AppError && error.statusCode === 409 && error.code === 'CONFLICT');
  assert.equal(attempts, 4);
});
test('unknown connection failures are never automatically replayed', async () => {
  let attempts = 0; const failure = new Error('connection outcome unknown');
  await assert.rejects(retryDriveTransaction(async () => { attempts++; throw failure; }), error => error === failure); assert.equal(attempts, 1);
});
