import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import { driveVerificationRoutes } from './verification-routes.js';
import { profileDraftSchema } from './verification-policy.js';

test('a readable operating area is valid with or without a confirmed map pin', () => {
  const area = { label: '  Ikeja, Lagos  ', coordinates: null };
  assert.equal(profileDraftSchema.parse({ version: 0, operatingArea: area }).operatingArea.label, 'Ikeja, Lagos');
  assert.ok(profileDraftSchema.safeParse({
    version: 4, operatingArea: { ...area, coordinates: { latitude: 6.6, longitude: 3.35 } },
  }).success);
  assert.equal(profileDraftSchema.safeParse({
    version: 0, operatingArea: { ...area, coordinates: { latitude: 91, longitude: 3.35 } },
  }).success, false);
  assert.equal(profileDraftSchema.safeParse({ version: 0, operatingArea: { ...area, postcode: '100001' } }).success, false);
});

test('onboarding, vault and aggregate governance reject unauthenticated access', async () => {
  const app = Fastify();
  await app.register(cookie);
  await driveVerificationRoutes(app);
  try {
    for (const route of [
      { method: 'POST', url: '/v1/drive/driver/verification/profile', payload: {} },
      { method: 'GET', url: '/v1/drive/driver/verification/vault' },
      { method: 'POST', url: '/v1/drive/driver/verification/vault/unlock', payload: { pin: '012345' } },
      { method: 'POST', url: '/v1/drive/driver/verification/vault/document', payload: { id: 'example', token: 'a'.repeat(64) } },
      { method: 'GET', url: '/v1/admin/drive/verification/governance' },
    ] as const) {
      const response = await app.inject(route);
      assert.equal(response.statusCode, 401, route.url);
      assert.equal(response.headers['cache-control'], 'private, no-store');
    }
  } finally {
    await app.close();
  }
});

test('Veriff callback validates the original bytes and the configured client before accepting a payload', async () => {
  const config = {
    DRIVE_VERIFF_SOLUTION: 'DOCUMENT_SELFIE', DRIVE_VERIFF_ENVIRONMENT: 'LIVE',
    DRIVE_VERIFF_IDV_API_KEY: 'test-key', DRIVE_VERIFF_IDV_SECRET: 'isolated-test-secret',
    DRIVE_VERIFF_API_BASE: 'https://stationapi.veriff.com',
  };
  const before = Object.fromEntries(Object.keys(config).map(key => [key, process.env[key]]));
  Object.assign(process.env, config);
  const app = Fastify();
  try {
    await driveVerificationRoutes(app);
    const body = '{ "malformed": }';
    const signature = createHmac('sha256', config.DRIVE_VERIFF_IDV_SECRET).update(body).digest('hex');
    const send = (payload: string, client: string) => app.inject({
      method: 'POST', url: '/v1/drive/verification/veriff/decision', payload,
      headers: { 'content-type': 'application/json', 'x-auth-client': client, 'x-hmac-signature': signature },
    });
    assert.equal((await send(body + ' ', config.DRIVE_VERIFF_IDV_API_KEY)).statusCode, 403);
    assert.equal((await send(body, 'unexpected-client')).statusCode, 403);
    assert.equal((await send(body, config.DRIVE_VERIFF_IDV_API_KEY)).statusCode, 400);
  } finally {
    await app.close();
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
