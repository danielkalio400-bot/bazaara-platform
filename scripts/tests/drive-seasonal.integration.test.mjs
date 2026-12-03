import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import Fastify from 'fastify';

const database = new URL(process.env.DRIVE_TEST_DATABASE_URL ?? 'http://invalid');
if (!['127.0.0.1', 'localhost', '[::1]'].includes(database.hostname) ||
    !/^\/drive_test_[a-f0-9]+$/.test(database.pathname)) throw Error('Use a disposable loopback drive_test database.');
Object.assign(process.env, { DATABASE_URL: database.href, REGION: 'NG', DRIVE_SEASONAL_SUSPENDED: 'false', NODE_ENV: 'test' });
const { db } = await import('../../packages/db/src/index.ts');
const { driveSeasonalRoutes } = await import('../../services/platform-api/src/drive/seasonal-routes.ts');
const { driveSeasonalLocalDate } = await import('../../packages/contracts/src/drive-seasonal.ts');

test('authorization, scheduling concurrency, activation, withdrawal and audit', async () => {
  const app = Fastify();
  app.addHook('onRequest', async req => {
    const userId = req.headers['x-local-test-user'];
    if (userId) req.auth = { userId, sessionId: 'isolated', channel: 'WEB', scopes: [] };
  });
  await driveSeasonalRoutes(app);
  try {
    const staff = await db.user.create({ data: { displayName: 'Isolated seasonal operator' } });
    const other = await db.user.create({ data: { displayName: 'Isolated unauthorized operator' } });
    const role = await db.role.create({ data: { key: randomUUID(), name: 'Isolated seasonal role', permissions: {
      create: ['operations.mobility.manage', 'admin.feature_flags'].map(key => ({
        permission: { connectOrCreate: { where: { key }, create: { key } } },
      })),
    } } });
    await db.userRole.create({ data: { userId: staff.id, roleId: role.id, scopeKey: 'platform' } });
    const localDate = driveSeasonalLocalDate(new Date(), 'NG');
    const event = 'mothers-day';
    const resourceId = ['NG', localDate, event].join(':');
    assert.equal(await db.driveSeasonalSchedule.count({ where: { id: resourceId } }), 0, 'Use a fresh disposable database.');
    const payload = { market: 'NG', event, localDate, priority: 2, version: 0, reason: 'Isolated approved regional date', reviewed: { mothersDay: localDate } };
    const request = (action, body, actor = staff) => app.inject({
      method: 'POST', url: '/v1/admin/drive/seasonal/' + action, payload: body, headers: { 'x-local-test-user': actor.id },
    });
    assert.equal((await request('approve', payload, other)).statusCode, 403);
    const approvals = await Promise.all([request('approve', payload), request('approve', payload)]);
    assert.deepEqual(approvals.map(response => response.statusCode), [200, 200]);
    assert.equal(await db.driveSeasonalSchedule.count({ where: { id: resourceId } }), 1);
    assert.equal((await app.inject({ url: '/v1/drive/seasonal' })).json().release?.event, event);
    assert.equal((await request('withdraw', { ...payload, version: 1, reason: 'Isolated withdrawal test' })).statusCode, 200);
    assert.equal((await app.inject({ url: '/v1/drive/seasonal' })).json().release, null);
    assert.equal(await db.auditLog.count({ where: { resourceType: 'DriveSeasonalSchedule', resourceId } }), 2);
  } finally {
    await app.close();
    await db.$disconnect();
  }
});
