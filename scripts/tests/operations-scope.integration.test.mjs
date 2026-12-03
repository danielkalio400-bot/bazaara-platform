import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { randomUUID } from 'node:crypto';

const database = process.env.DRIVE_TEST_DATABASE_URL;
if (!database || !['localhost', '127.0.0.1', '[::1]'].includes(new URL(database).hostname)
  || !/^\/drive_test_[a-f0-9]+$/.test(new URL(database).pathname)) {
  throw new Error('Use a disposable loopback drive_test database.');
}
Object.assign(process.env, { DATABASE_URL: database, NODE_ENV: 'test' });
const { default: Fastify } = await import('fastify');
const { default: cookie } = await import('@fastify/cookie');
const { db } = await import('../../packages/db/src/index.ts');
const { operationsManagementRoutes } = await import('../../services/platform-api/src/operations/management-routes.ts');
const { shoppingClassifiedRoutes } = await import('../../services/platform-api/src/shopping/classifieds.ts');
const { forwardConsole } = await import('../../packages/management-console/src/proxy.ts');
const app = Fastify();
await app.register(cookie);
app.addHook('onRequest', async req => {
  if (req.headers['x-fixture-user']) req.auth = { userId: req.headers['x-fixture-user'], sessionId: 'isolated' };
});
app.setErrorHandler((error, req, reply) => reply.code(error.statusCode ?? (error.name === 'ZodError' ? 400 : 500))
  .send({ error: { code: error.code, message: error.message } }));
await operationsManagementRoutes(app);
await shoppingClassifiedRoutes(app);
await app.ready();

async function user(permissions = []) {
  const fixture = await db.user.create({ data: { displayName: 'Operations scope fixture' } });
  if (permissions.length) {
    const role = await db.role.create({ data: { key: randomUUID(), name: 'Fixture role', permissions: {
      create: permissions.map(key => ({ permission: { connectOrCreate: { where: { key }, create: { key } } } })),
    } } });
    await db.userRole.create({ data: { userId: fixture.id, roleId: role.id } });
  }
  return fixture;
}

async function call(method, url, account, payload, status = 200) {
  const response = await app.inject({ method, url, payload, headers: account ? { 'x-fixture-user': account.id } : {} });
  assert.equal(response.statusCode, status, response.body);
  return response;
}
const management = '/v1/operations/management/';
const listings = '/v1/shopping/classifieds';
test.after(async () => { await app.close(); await db.$disconnect(); });

test('planning requires finance and command permissions and returns exact illustrative figures', async () => {
  const command = await user(['operations.command.read']);
  const both = await user(['operations.command.read', 'payment.read']);
  const route = management + 'revenue-scenario';
  await call('GET', route, null, undefined, 401);
  await call('GET', route, command, undefined, 403);
  const result = await call('GET', route, both);
  assert.equal(result.headers['cache-control'], 'private, no-store');
  assert.deepEqual(result.json().monthly, { nigeria: 137.31, ghana: 27.46, combined: 164.77 });
  assert.equal(result.json().combinedAnnual, 1977.24);
});

test('market reporting isolates recorded Nigerian and Ghanaian businesses and support cases', async () => {
  const employee = await user(['operations.command.read']);
  const customer = await user();
  await db.organization.create({ data: {
    displayName: 'Fixture Ghana business', legalName: 'Fixture Ghana business', country: 'GH', type: 'SELLER',
  } });
  await db.supportCase.create({ data: { userId: customer.id, region: 'NG', category: 'SHOPPING', subject: 'Fixture', description: 'Fixture' } });
  const requestMarket = country => {
    const request = new Request('http://localhost:3002/api/console/market-report?country=' + country, {
      headers: { cookie: 'fixture=' + employee.id },
    });
    return forwardConsole(request, ['market-report'], async url => {
      const response = await app.inject({ url: url.pathname + url.search, headers: { 'x-fixture-user': employee.id } });
      return new Response(response.body, { status: response.statusCode });
    });
  };
  await call('GET', management + 'market-report?country=GH', customer, undefined, 403);
  assert.equal((await requestMarket('US')).status, 400);
  const gh = await (await requestMarket('GH')).json();
  const ng = await (await requestMarket('NG')).json();
  assert.deepEqual([gh.country, gh.newBusinesses, gh.supportOpened], ['GH', 1, 0]);
  assert.deepEqual([ng.country, ng.newBusinesses, ng.supportOpened], ['NG', 0, 1]);
});

test('the additive migration preserves an existing user and supports country, consent, ownership and duplicate checks', async () => {
  const seller = await user();
  const other = await user();
  const input = { country: 'GH', title: 'Fixture listing', description: 'Isolated description', priceMinor: 12500, contactEmail: 'fixture@example.test', publishContact: true };
  await call('GET', listings + '?country=GH', null, undefined, 503);
  const sql = await readFile(new URL('../../packages/db/prisma/migrations/20261111120000_shopping_classified_listings/migration.sql', import.meta.url), 'utf8');
  await db.$transaction(async tx => {
    for (const statement of sql.split(';').map(value => value.trim()).filter(Boolean)) await tx.$executeRawUnsafe(statement);
  });
  assert.ok(await db.user.findUnique({ where: { id: seller.id } }));
  await call('POST', listings, null, input, 401);
  await call('POST', listings, seller, { ...input, publishContact: false }, 400);
  const [first, retry] = await Promise.all([call('POST', listings, seller, input), call('POST', listings, seller, input)]);
  const { id } = first.json().listing;
  assert.equal(retry.json().listing.id, id);
  assert.equal(await db.auditLog.count({ where: { resourceId: id, action: 'shopping.classified.published' } }), 1);
  const gh = (await call('GET', listings + '?country=GH', null)).json().listings;
  assert.deepEqual(gh.map(listing => listing.id), [id]);
  assert.equal(gh[0].sellerUserId, undefined);
  assert.deepEqual((await call('GET', listings + '?country=NG', null)).json().listings, []);
  await call('GET', listings + '/mine', null, undefined, 401);
  assert.deepEqual((await call('GET', listings + '/mine', other)).json().listings, []);
  await call('DELETE', listings + '/' + id, other, undefined, 404);
  await call('DELETE', listings + '/' + id, seller);
  await call('DELETE', listings + '/' + id, seller);
  assert.equal(await db.auditLog.count({ where: { resourceId: id, action: 'shopping.classified.archived' } }), 1);
  assert.deepEqual((await call('GET', listings + '?country=GH', null)).json().listings, []);
});
