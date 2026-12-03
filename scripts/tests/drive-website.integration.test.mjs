import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const database = process.env.DRIVE_TEST_DATABASE_URL;
if (!database || !['localhost', '127.0.0.1', '[::1]'].includes(new URL(database).hostname)
  || !/^\/drive_test_[a-f0-9]+$/.test(new URL(database).pathname)) throw Error('Use a disposable loopback drive_test database.');
Object.assign(process.env, { DATABASE_URL: database, NODE_ENV: 'test' });

const { default: Fastify } = await import('fastify');
const { default: cookie } = await import('@fastify/cookie');
const { db } = await import('../../packages/db/src/index.ts');
const { driveWebsiteRoutes } = await import('../../services/platform-api/src/drive/website-routes.ts');
const { forwardSpecialist } = await import('../../apps/operations-web/lib/specialist-gateway.ts');
const app = Fastify();
await app.register(cookie);
app.addHook('onRequest', async req => {
  if (req.headers['x-drive-test-user']) req.auth = { userId: req.headers['x-drive-test-user'], sessionId: 'isolated' };
});
app.setErrorHandler((error, request, reply) => reply.code(error.statusCode ?? (error.name === 'ZodError' ? 400 : 500))
  .send({ error: { code: error.code, message: error.message } }));
await driveWebsiteRoutes(app);
await app.ready();

async function staff(permissions) {
  const user = await db.user.create({ data: { displayName: 'Isolated website reviewer' } });
  const role = await db.role.create({ data: { key: randomUUID(), name: 'Isolated website role', permissions: {
    create: permissions.map(key => ({ permission: { connectOrCreate: { where: { key }, create: { key } } } })),
  } } });
  await db.userRole.create({ data: { userId: user.id, roleId: role.id } });
  return user;
}
async function call(method, url, user, payload, status = 200, key = randomUUID()) {
  const response = await app.inject({ method, url, payload, headers: {
    ...(user ? { 'x-drive-test-user': user.id } : {}), 'idempotency-key': key,
  } });
  assert.equal(response.statusCode, status, response.body);
  return response.json();
}
test.after(async () => { await app.close(); await db.$disconnect(); });

test('country publication requires independent authority, with private drafts, safe links and audited rollback', async () => {
  const editor = await staff(['operations.mobility.manage', 'admin.feature_flags']);
  const operator = await staff(['operations.mobility.manage']);
  const admin = await staff(['operations.mobility.manage', 'admin.feature_flags', 'drive.website.legal.approve']);
  const route = '/v1/admin/drive/website';
  const publicRoute = '/v1/drive/website-content?market=';
  const scope = { market: 'GH', section: 'home' };
  const payload = { ...scope, content: { title: 'First approved title', body: 'Content for an isolated site fixture.', links: [{ label: 'Riders', href: '/riders' }] }, reason: 'Isolated content draft.' };
  await call('GET', publicRoute + 'GH', null, undefined, 503);
  const sql = await readFile(new URL('../../packages/db/prisma/migrations/20261111180000_drive_website_content/migration.sql', import.meta.url), 'utf8');
  await db.$transaction(async tx => {
    for (const statement of sql.split(';').map(line => line.trim()).filter(line => line && !['BEGIN', 'COMMIT'].includes(line)))
      await tx.$executeRawUnsafe(statement);
  });
  await call('GET', route + '?market=GH&section=home', null, undefined, 401);
  await call('POST', route, editor, { ...payload, content: { ...payload.content, links: [{ label: 'Bad link', href: '//other.example/path' }] } }, 400);
  const key = randomUUID();
  const first = await call('POST', route, editor, payload, 200, key);
  assert.deepEqual(await call('POST', route, editor, payload, 200, key), first);
  assert.deepEqual((await call('GET', publicRoute + 'GH')).sections, {});
  const historyRequest = new Request('http://localhost:3002/api/operations' + route + '?market=GH&section=home&actor=spoof', {
    headers: { cookie: 'isolated=employee' },
  });
  const gateway = await forwardSpecialist(historyRequest, route.slice(1).split('/'), async url => {
    assert.equal(url.searchParams.get('actor'), null);
    const response = await app.inject({ url: url.pathname + url.search, headers: { 'x-drive-test-user': operator.id } });
    return new Response(response.body, { status: response.statusCode });
  });
  assert.equal(gateway.status, 200);
  assert.equal(gateway.headers.get('cache-control'), 'no-store');
  assert.equal((await gateway.json()).canPublish, false);
  const decide = (revision, reviewer, expectedCurrentId, status = 200, action = 'PUBLISH') =>
    call('POST', route + '/' + revision + '/decision', reviewer, { reason: 'Independent publication review.', expectedCurrentId, action }, status);
  await decide(first.id, operator, null, 403);
  await decide(first.id, editor, null, 403);
  await decide(first.id, admin, null);
  assert.equal((await call('GET', publicRoute + 'GH')).sections.home.title, 'First approved title');
  assert.deepEqual((await call('GET', publicRoute + 'NG')).sections, {});
  const second = await call('POST', route, editor, { ...payload, content: { ...payload.content, title: 'Second approved title' } });
  await decide(second.id, admin, null, 409);
  await decide(second.id, admin, first.id);
  const restored = await decide(first.id, admin, second.id, 200, 'RESTORE');
  assert.notEqual(restored.id, first.id);
  assert.equal((await call('GET', publicRoute + 'GH')).sections.home.title, 'First approved title');
  assert.equal(await db.auditLog.count({ where: { action: 'drive.website.restored', resourceId: restored.id, actorUserId: admin.id } }), 1);
  const legal = await call('POST', route, admin, { ...payload, section: 'privacy' });
  await decide(legal.id, editor, null, 403);
  assert.equal((await call('GET', publicRoute + 'GH')).sections.privacy, undefined);
  const driverPolicy = await call('POST', route, editor, { ...payload, section: 'driver-privacy', content: {
    title: 'Isolated Driver privacy policy', body: 'Test-only policy content.', links: [],
  } });
  await decide(driverPolicy.id, admin, null);
  const legalPublication = await call('GET', publicRoute + 'GH');
  const { websiteLinks } = await import('../../services/platform-api/src/drive/experience-policy.ts');
  const previousSite = process.env.DRIVE_SITE_URL;
  try {
    process.env.DRIVE_SITE_URL = 'https://drive.example.org';
    const sections = new Set(Object.keys(legalPublication.sections));
    assert.equal(websiteLinks('DRIVER', 'GH', sections).links.privacy, 'https://drive.example.org/legal/driver-privacy?market=GH');
    assert.equal(websiteLinks('RIDER', 'GH', sections).links.driver, 'https://drive.example.org/download?market=GH#driver');
    assert.equal(websiteLinks('RIDER', 'GH', sections).links.privacy, null);
    assert.equal(websiteLinks('DRIVER', 'NG', new Set()).links.privacy, null);
  } finally {
    if (previousSite === undefined) delete process.env.DRIVE_SITE_URL;
    else process.env.DRIVE_SITE_URL = previousSite;
  }
  const achievement = await call('POST', route, editor, { ...payload, section: 'achievements', content: {
    title: 'Isolated milestone title', body: 'Test-only approved milestone.', links: [],
    achievementDate: '2026-11-01', evidence: 'https://evidence.example.com/isolated-milestone',
  } });
  assert.equal((await call('GET', publicRoute + 'GH')).sections.achievements, undefined);
  await decide(achievement.id, admin, null);
  const milestone = await call('GET', publicRoute + 'GH');
  assert.equal(milestone.versions.achievements.id, achievement.id);
  assert.equal(milestone.sections.achievements.evidence, undefined);

  const listing = 'https://play.google.com/store/apps/details?id=com.bazaara.bazaaradrive';
  const release = { ...payload, section: 'release-rider-android', content: {
    title: 'Isolated Rider release', body: 'Test-only release metadata.', links: [],
    release: { version: '2.6.0', releaseDate: '2026-11-01', storeUrl: listing }, evidence: 'https://evidence.example.com/isolated-release',
  } };
  await call('POST', route, editor, { ...release, section: 'release-driver-android' }, 400);
  const releaseDraft = await call('POST', route, editor, release);
  const check = route + '/' + releaseDraft.id + '/check';
  await call('GET', check, null, undefined, 401);
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response('', { status: 404 });
    await decide(releaseDraft.id, admin, null, 409);
    globalThis.fetch = async () => new Response('<head><link rel="canonical" href="' + listing + '"><meta property="og:title" content="Isolated fixture"></head>');
    assert.ok((await call('GET', check, operator)).verifiedAt);
    await decide(releaseDraft.id, admin, null);
  } finally { globalThis.fetch = originalFetch; }
  const availability = await call('GET', publicRoute + 'GH');
  assert.match(availability.sections['release-rider-android'].release.storeUrl, /gl=GH/);
  assert.equal(availability.sections['release-rider-android'].evidence, undefined);
  assert.deepEqual((await call('GET', publicRoute + 'NG')).sections, {});

  if (process.env.DRIVE_TEST_WEBSITE_RENDER === '1') {
    process.env.DRIVE_SITE_CONTENT_API_ORIGIN = await app.listen({ host: '127.0.0.1', port: 0 });
    process.env.DRIVE_SITE_MARKET = 'GH';
    const { default: next } = await import('next');
    const site = next({ dev: false, dir: fileURLToPath(new URL('../../apps/drive-site-web', import.meta.url)), quiet: true });
    await site.prepare();
    const server = createServer(site.getRequestHandler());
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
      const origin = 'http://127.0.0.1:' + server.address().port;
      const response = await fetch(origin, { signal: AbortSignal.timeout(10_000) });
      assert.equal(response.status, 200);
      const html = await response.text();
      assert.match(html, /First approved title/);
      assert.doesNotMatch(html, /Second approved title/);
      const privacy = await fetch(origin + '/legal/privacy', { signal: AbortSignal.timeout(10_000) });
      assert.equal(privacy.status, 200);
      assert.match(await privacy.text(), /WORKING DRAFT/);
      const driverPrivacy = await fetch(origin + '/legal/driver-privacy?market=GH');
      assert.equal(driverPrivacy.status, 200);
      assert.match(await driverPrivacy.text(), /Isolated Driver privacy policy/);
      const missing = await fetch(origin + '/legal/driver-privacy?market=NG');
      assert.equal(missing.status, 404);
      const milestones = await (await fetch(origin + '/achievements?market=GH')).text();
      assert.match(milestones, /Isolated milestone title/);
      assert.doesNotMatch(milestones, /evidence\.example\.com/);
      const gh = await (await fetch(origin + '/download?market=GH')).text();
      const ng = await (await fetch(origin + '/download?market=NG')).text();
      assert.match(gh, /com\.bazaara\.bazaaradrive/);
      assert.doesNotMatch(ng, /com\.bazaara\.bazaaradrive/);
      assert.match(ng, /No verified public release/);
    } finally {
      await new Promise(resolve => server.close(resolve));
      await site.close();
    }
  }
});
