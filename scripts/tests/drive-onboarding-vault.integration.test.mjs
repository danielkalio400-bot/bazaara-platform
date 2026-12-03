import assert from 'node:assert/strict';
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import Fastify from 'fastify';

const database = process.env.DRIVE_TEST_DATABASE_URL;
if (!database || !['localhost', '127.0.0.1', '[::1]'].includes(new URL(database).hostname) ||
  !/^\/drive_test_[a-f0-9]+$/.test(new URL(database).pathname)) throw Error('Use a disposable loopback drive_test database.');
const directory = await mkdtemp(join(tmpdir(), 'drive-vault-test-'));
Object.assign(process.env, {
  DATABASE_URL: database, NODE_ENV: 'test', DRIVE_PRIVATE_MEDIA_PROVIDER: 'LOCAL',
  DRIVE_PRIVATE_MEDIA_DIRECTORY: directory, DRIVE_PRIVATE_MEDIA_KEY: randomBytes(32).toString('hex'),
  DRIVE_DOCUMENT_VAULT_KEY: randomBytes(32).toString('hex'),
});
const { db } = await import('../../packages/db/src/index.ts');
const { hashPassword } = await import('../../packages/security/src/index.ts');
const { driveVerificationRoutes } = await import('../../services/platform-api/src/drive/verification-routes.ts');
const { writePrivate, privateBucket, removePrivateLocal } = await import('../../services/platform-api/src/drive/private-media.ts');
const app = Fastify();
app.addHook('onRequest', async req => {
  req.auth = { userId: req.headers['x-test-user'], sessionId: req.headers['x-test-session'], channel: 'NATIVE',
    scopes: [req.headers['x-test-scope'] ?? 'drive.driver'], verificationLevel: 'BASIC' };
  if (req.headers['x-test-channel'] === 'WEB') req.auth.channel = 'WEB';
});
app.setErrorHandler((error, _req, reply) => reply.code(error.statusCode ?? (error.name === 'ZodError' ? 400 : 500))
  .send({ error: error.message }));
await driveVerificationRoutes(app);
const base = '/v1/drive/driver/verification';
let objectKey;
async function call(user, path, { body, session = 'test-session', scope, key = randomUUID(), status = 200, channel = 'NATIVE' } = {}) {
  const response = await app.inject({
    method: body === undefined ? 'GET' : 'POST', url: base + path, payload: body,
    headers: { 'x-test-user': user.id, 'x-test-session': session, 'idempotency-key': key, 'x-test-channel': channel, ...(scope && { 'x-test-scope': scope }) },
  });
  assert.equal(response.statusCode, status, response.body);
  assert.equal(response.headers['cache-control'], 'private, no-store');
  return response.json();
}

test('onboarding resumes from a persisted profile and rejects stale writes', async () => {
  const user = await db.user.create({ data: { displayName: 'Isolated driver profile' } });
  const key = randomUUID();
  const body = { version: 0, operatingArea: { label: 'Ikeja, Lagos', coordinates: null } };
  const created = await call(user, '/profile', { body, key });
  assert.equal(created.case.vehicle, null);
  assert.equal(created.case.ninStatus, 'NOT_CONFIGURED');
  assert.deepEqual(await call(user, '/profile', { body, key }), created);
  const read = await call(user, '');
  assert.equal(read.case.operatingArea.label, 'Ikeja, Lagos');
  assert.equal(read.case.version, created.case.version);
  await call(user, '/profile', { body, status: 409 });
  await call(user, '/profile', { body, scope: 'drive.rider', status: 403 });
});

test('vault protects submitted evidence, binds grants to accounts and sessions and locks after five failures', async () => {
  const user = await db.user.create({ data: { displayName: 'Isolated vault driver' } });
  const other = await db.user.create({ data: { displayName: 'Another isolated account' } });
  const row = await db.driveVerificationCase.create({ data: { userId: user.id, status: 'SUBMITTED' } });
  const bytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGMAAQAABQABDQottAAAAABJRU5ErkJggg==', 'base64');
  const kind = 'DRIVER_LICENCE';
  objectKey = `drive-verification/${user.id}/${row.id}/${kind}/${randomUUID()}`;
  const bucket = privateBucket();
  await writePrivate(bucket, objectKey, bytes, 'image/png');
  const asset = await db.mediaAsset.create({ data: {
    ownerUserId: user.id, bucket, objectKey, mediaType: 'IMAGE', contentType: 'image/png', status: 'READY',
    visibility: 'PRIVATE', byteSize: bytes.length, checksumSha256: createHash('sha256').update(bytes).digest('hex'),
  }});
  const evidence = await db.driveVerificationEvidence.create({ data: {
    caseId: row.id, assetId: asset.id, kind, expiresAt: new Date(Date.now() + 86_400_000),
  }});
  assert.deepEqual(await call(user, '/vault'), { configured: true, enrolled: false });
  await call(user, '/vault/setup', { body: { pin: '039514' } });
  await call(user, '/vault/setup', { body: { pin: '111111' }, status: 409 });
  await call(user, '/vault/reset', { body: { pin: '111111' }, status: 403 });
  await call(user, '/evidence/' + evidence.id, { status: 403 });
  const grant = await call(user, '/vault/unlock', { body: { pin: '039514' } });
  const body = { token: grant.token };
  assert.deepEqual(await call(user, '/vault/documents', { body }), {
    documents: [{ id: evidence.id, kind, expiresAt: null, status: 'AWAITING_REVIEW' }],
  });
  await call(other, '/vault/documents', { body, status: 403 });
  await call(user, '/vault/documents', { body, session: 'other-session', status: 403 });
  await call(user, '/vault/documents', { body, scope: 'drive.rider', status: 403 });
  const file = await call(user, '/vault/document', { body: { ...body, id: evidence.id } });
  assert.deepEqual(Buffer.from(file.data, 'base64'), bytes);
  assert.equal(await db.auditLog.count({ where: { action: 'drive.vault.document_opened', resourceId: evidence.id } }), 1);
  await call(user, '/vault/lock', { body });
  await call(user, '/vault/documents', { body, status: 403 });
  for (let attempt = 1; attempt <= 5; attempt++) {
    await call(user, '/vault/unlock', { body: { pin: '000000' }, status: attempt === 5 ? 429 : 403 });
  }
  await call(user, '/vault/unlock', { body: { pin: '039514' }, status: 429 });
  const stored = await db.driveDocumentVault.findUniqueOrThrow({ where: { userId: user.id } });
  assert.match(stored.pinHash, /^[0-9a-f]{64}$/);
  assert.equal(stored.failedAttempts, 5);
  assert.equal(stored.unlockHash, null);
  const currentPassword = 'Local test password for BazID recovery';
  await db.passwordCredential.create({ data: { userId: user.id, passwordHash: await hashPassword(currentPassword) } });
  await call(user, '/vault/reset', { body: { pin: '765123', currentPassword: 'wrong' }, channel: 'WEB', status: 401 });
  await call(user, '/vault/reset', { body: { pin: '765123', currentPassword }, channel: 'WEB' });
  await call(user, '/vault/unlock', { body: { pin: '039514' }, status: 403 });
  const recovered = await call(user, '/vault/unlock', { body: { pin: '765123' } });
  await call(user, '/vault/documents', { body: { token: recovered.token } });
});

test('signed Veriff callbacks record a single result and keep driver eligibility pending', async () => {
  const environment = {
    DRIVE_VERIFF_SOLUTION: 'DOCUMENT_SELFIE', DRIVE_VERIFF_ENVIRONMENT: 'LIVE',
    DRIVE_VERIFF_IDV_API_KEY: 'isolated-veriff-key', DRIVE_VERIFF_IDV_SECRET: 'isolated-veriff-secret',
    DRIVE_VERIFF_API_BASE: 'https://stationapi.veriff.com',
  };
  const before = Object.fromEntries(Object.keys(environment).map(key => [key, process.env[key]]));
  Object.assign(process.env, environment);
  try {
    const user = await db.user.create({ data: { displayName: 'Isolated Veriff applicant' } });
    const providerSessionId = randomUUID();
    const providerBinding = 'idv-' + randomUUID();
    const providerStartedAt = new Date(Date.now() - 30_000);
    const row = await db.driveVerificationCase.create({ data: {
      userId: user.id, status: 'SUBMITTED', providerSessionId, providerBinding, providerStartedAt,
      providerStatus: 'PENDING', identityType: 'NATIONAL_ID', identityCountry: 'NG',
    }});
    const send = async (decisionTime, binding = providerBinding) => {
      const payload = JSON.stringify({ status: 'success', verification: {
        id: providerSessionId, vendorData: binding, status: 'approved', code: 9001,
        decisionTime, document: { type: 'ID_CARD', country: 'NG' }, person: { firstName: 'Isolated' },
      }});
      return app.inject({ method: 'POST', url: '/v1/drive/verification/veriff/decision', payload, headers: {
        'content-type': 'application/json', 'x-auth-client': environment.DRIVE_VERIFF_IDV_API_KEY,
        'x-hmac-signature': createHmac('sha256', environment.DRIVE_VERIFF_IDV_SECRET).update(payload).digest('hex'),
      }});
    };
    const now = new Date().toISOString();
    assert.equal((await send(now)).statusCode, 204);
    assert.equal((await db.driveVerificationCase.findUniqueOrThrow({ where: { id: row.id } })).providerStatus, 'PENDING');
    await db.driveVerificationCase.update({ where: { id: row.id }, data: { consentedAt: providerStartedAt } });
    assert.equal((await send(now, 'idv-wrong')).statusCode, 204);
    const deliveries = await Promise.all([send(now), send(now)]);
    assert.deepEqual(deliveries.map(delivery => delivery.statusCode), [204, 204]);
    const updated = await db.driveVerificationCase.findUniqueOrThrow({ where: { id: row.id } });
    assert.equal(updated.providerStatus, 'PASSED');
    assert.equal(updated.status, 'SUBMITTED');
    assert.equal(await db.driveDriverProfile.count({ where: { userId: user.id } }), 0);
    assert.equal(await db.auditLog.count({ where: { action: 'drive.verification.provider_decided', resourceId: row.id } }), 1);
  } finally {
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test.after(async () => {
  await app.close();
  await db.$disconnect();
  if (objectKey) await removePrivateLocal(objectKey);
  await rmdir(directory);
});
