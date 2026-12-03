import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { FastifyInstance } from 'fastify';

process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.DATABASE_URL ??= 'postgresql://bchat_test:bchat_test@127.0.0.1:5432/bchat_test';

let app: FastifyInstance;
before(async () => {
  const { buildApp } = await import('../app.js');
  app = await buildApp();
  await app.ready();
});
after(async () => { await app?.close(); });

test('the full platform API boots with each BChat route registered once', async () => {
  const result = await app.inject({ method: 'GET', url: '/v1/bchat/v2/health' });
  assert.equal(result.statusCode, 200);
  assert.deepEqual(result.json(), { service: 'bchat', release: '0.8.2', apiVersion: 2, storage: { provider: 'bcloud', configured: Boolean(process.env.BCLOUD_S3_BUCKET && process.env.BCLOUD_S3_ACCESS_KEY_ID && process.env.BCLOUD_S3_SECRET_ACCESS_KEY) } });
  assert.equal(result.headers['cache-control'], 'no-store');
});
test('all initial workspace endpoints resolve and require authentication instead of returning 404', async () => {
  for (const path of ['state', 'conversations', 'statuses', 'channels', 'communities', 'search?q=test', 'backup', 'nova', 'conversations/test-conversation/games']) {
    const result = await app.inject({ method: 'GET', url: '/v1/bchat/v2/' + path });
    assert.equal(result.statusCode, 401, path + ': ' + result.body);
  }
});
test('recovery ceremonies coexist with existing BazID account passkeys', async () => {
  for (const url of ['/v1/bazid/recovery-passkeys', '/v1/bazid/recovery-passkeys/registration/options', '/v1/bazid/passkeys/options']) {
    const result = await app.inject({ method: url.endsWith('options') ? 'POST' : 'GET', url, payload: url.endsWith('options') ? {} : undefined });
    assert.equal(result.statusCode, 401, url + ': ' + result.body);
  }
});
test('the account guard runs before any BChat request with a stale device identity', async () => {
  const result = await app.inject({ method: 'GET', url: '/v1/bchat/v2/conversations', headers: { 'x-bchat-account': 'another-account' } });
  assert.equal(result.statusCode, 401);
});

