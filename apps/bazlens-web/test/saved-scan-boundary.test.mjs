import test from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server.js';
import { loadRoute } from './route-loader.mjs';

const routes = await loadRoute(new URL('../app/api/items/route.ts', import.meta.url));
const deletion = await loadRoute(new URL('../app/api/items/[id]/route.ts', import.meta.url));
const security = await loadRoute(new URL('../app/api/_security.ts', import.meta.url));
const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const json = (value, status = 200) => Response.json(value, { status });
const environmentKeys = ['PRODUCT_API_ORIGIN', 'PRODUCT_INTERNAL_SECRET', 'BAZID_API_ORIGIN', 'API_BASE_URL', 'BAZID_COOKIE_NAME', 'BAZLENS_WEB_ORIGIN'];

function fixture(t, { identity = () => json({ user: { id: 'verified-account' } }), service = (_, options) => json(options.method === 'GET' ? { items: [] } : { ok: true }, options.method === 'POST' ? 201 : 200) } = {}) {
  const before = Object.fromEntries(environmentKeys.map(key => [key, process.env[key]])), originalFetch = globalThis.fetch, calls = [];
  Object.assign(process.env, { PRODUCT_API_ORIGIN: 'https://trusted-scan-service.test', PRODUCT_INTERNAL_SECRET: 'server-only-product-secret-at-least-32-characters', BAZID_API_ORIGIN: 'https://trusted-bazid-service.test', BAZID_COOKIE_NAME: 'bazid_session' });
  delete process.env.API_BASE_URL;
  delete process.env.BAZLENS_WEB_ORIGIN;
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), options });
    return String(url).endsWith('/v1/bazid/me') ? identity(url, options) : service(url, options);
  };
  t.after(() => {
    globalThis.fetch = originalFetch;
    for (const key of environmentKeys) if (before[key] === undefined) delete process.env[key]; else process.env[key] = before[key];
  });
  return calls;
}
function request(method = 'GET', { cookie = 'bazid_session=fixture-session; bazid_sub=forged-account; unrelated=private-cookie', origin = 'http://127.0.0.1:3041', host = '127.0.0.1:3041', headers = {}, body = JSON.stringify({ title: 'Fixture scan', body: 'Local fixture notes.' }), url = 'http://localhost:3041/api/items' } = {}) {
  const supplied = { ...headers, authorization: 'Bearer forged-browser-identity', 'x-bazaara-user': 'forged-account', 'x-bazaara-internal': 'forged-browser-secret' };
  if (cookie !== null) supplied.cookie = cookie;
  if (origin !== null) supplied.origin = origin;
  if (host !== null) supplied.host = host;
  if (method === 'POST' && !('content-type' in supplied)) supplied['content-type'] = 'application/json';
  return new NextRequest(url, { method, headers: supplied, ...(method === 'POST' ? { body, ...(body instanceof ReadableStream ? { duplex: 'half' } : {}) } : {}) });
}
const remove = (request_, scanId = id) => deletion.DELETE(request_, { params: Promise.resolve({ id: scanId }) });

test('forged account cookies, absent sessions and local-dev cannot access saved scans', async t => {
  const calls = fixture(t);
  for (const cookie of [null, '', 'bazid_sub=victim', 'bazid_sub=local-dev', 'unrelated=present']) {
    assert.equal((await routes.GET(request('GET', { cookie }))).status, 401);
    assert.equal((await routes.POST(request('POST', { cookie }))).status, 401);
    assert.equal((await remove(request('DELETE', { cookie }))).status, 401);
  }
  assert.equal(calls.length, 0);
});

test('GET, POST and DELETE use only the fixed BazID verified subject and keep credentials server-side', async t => {
  const calls = fixture(t);
  for (const method of ['GET', 'POST', 'DELETE']) {
    const response = method === 'DELETE' ? await remove(request(method)) : await routes[method](request(method));
    assert.equal(response.status, method === 'POST' ? 201 : 200);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
    const text = await response.text();
    assert.equal(text.includes('fixture-session'), false);
    assert.equal(text.includes('server-only-product-secret'), false);
  }
  assert.equal(calls.length, 6);
  for (let offset = 0; offset < calls.length; offset += 2) {
    const identity = calls[offset], service = calls[offset + 1];
    assert.equal(identity.url, 'https://trusted-bazid-service.test/v1/bazid/me');
    assert.deepEqual(identity.options.headers, { accept: 'application/json', cookie: 'bazid_session=fixture-session' });
    assert.equal(identity.options.redirect, 'error');
    assert.equal(identity.options.signal instanceof AbortSignal, true);
    assert.equal(service.url, 'https://trusted-scan-service.test/api/v1/items' + (service.options.method === 'DELETE' ? '/' + id : ''));
    assert.equal(service.options.headers['x-bazaara-user'], 'verified-account');
    assert.equal(service.options.headers['x-bazaara-internal'], 'server-only-product-secret-at-least-32-characters');
    assert.equal('cookie' in service.options.headers, false);
    assert.equal('authorization' in service.options.headers, false);
    assert.equal(service.options.redirect, 'error');
    assert.equal(service.options.cache, 'no-store');
    assert.equal(service.options.signal instanceof AbortSignal, true);
  }
  assert.deepEqual(JSON.parse(calls[3].options.body), { title: 'Fixture scan', body: 'Local fixture notes.' });
});

test('mutation origin uses validated Host when Next canonicalizes 127.0.0.1 to localhost', async t => {
  const calls = fixture(t);
  assert.equal((await routes.POST(request('POST'))).status, 201);
  assert.equal((await remove(request('DELETE'))).status, 200);
  for (const change of [{ origin: null }, { origin: 'https://attacker.test' }, { host: null }, { host: '127.0.0.1:3041@attacker.test' }, { host: '127.0.0.1:3041/path' }, { headers: { 'sec-fetch-site': 'cross-site' } }, { origin: 'https://attacker.test', headers: { 'x-forwarded-host': 'attacker.test', 'x-forwarded-proto': 'https' } }]) {
    assert.equal((await routes.POST(request('POST', change))).status, 403);
    assert.equal((await remove(request('DELETE', change))).status, 403);
  }
  assert.equal(calls.length, 4);
  process.env.BAZLENS_WEB_ORIGIN = 'https://lens.example';
  assert.equal((await routes.POST(request('POST'))).status, 403);
  assert.equal((await routes.POST(request('POST', { origin: 'https://lens.example' }))).status, 201);
});

test('unverified, unsafe, malformed and oversized identity responses never reach scan storage', async t => {
  for (const identity of [() => json({ user: { id: 'forged-account' } }, 401), () => json({}, 503), () => json({ user: { id: 'local-dev' } }), () => json({ user: { id: '../other-account' } }), () => json({ user: { id: 'user\nheader' } }), () => json({ user: { id: 'x'.repeat(97) } }), () => new Response('not-json', { headers: { 'content-type': 'application/json' } }), () => new Response('<html>login</html>', { headers: { 'content-type': 'text/html' } }), () => new Response(new Uint8Array(65_537), { headers: { 'content-type': 'application/json' } }), () => { throw Error('fixture identity unavailable'); }]) {
    const calls = fixture(t, { identity });
    const response = await routes.GET(request());
    assert.ok([401, 502].includes(response.status));
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url.endsWith('/v1/bazid/me'), true);
  }
});

test('invalid service configuration cannot redirect sessions or credentials', async t => {
  const calls = fixture(t);
  for (const key of ['BAZID_API_ORIGIN', 'PRODUCT_API_ORIGIN']) {
    const valid = process.env[key];
    for (const value of ['http://public-service.test', 'https://user:password@service.test', 'https://service.test/path', 'https://service.test/?target=elsewhere', 'https://service.test/#fragment', 'file:///private']) {
      process.env[key] = value;
      assert.equal((await routes.GET(request())).status, 503);
    }
    process.env[key] = valid;
  }
  for (const value of ['', 'short', 'REPLACE_WITH_RANDOM_SECRET']) {
    process.env.PRODUCT_INTERNAL_SECRET = value;
    assert.equal((await routes.GET(request())).status, 503);
  }
  assert.equal(calls.length, 0);
});

test('JSON input, identifier and streaming request bounds apply before identity forwarding', async t => {
  const calls = fixture(t);
  for (const change of [{ headers: { 'content-type': 'text/plain' } }, { body: '{bad-json' }, { body: JSON.stringify({ title: 'Fixture', body: 'notes', user: 'victim' }) }, { body: JSON.stringify({ title: '', body: 'notes' }) }, { body: JSON.stringify({ title: 'Fixture', body: 'x'.repeat(4001) }) }]) assert.ok([400, 415].includes((await routes.POST(request('POST', change))).status));
  for (const change of [{ body: 'x'.repeat(32_769) }, { headers: { 'content-length': '32769' } }, { body: new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(32_769)); controller.close(); } }) }]) assert.equal((await routes.POST(request('POST', change))).status, 413);
  assert.equal((await remove(request('DELETE'), '../victim')).status, 400);
  assert.equal((await routes.GET(request('GET', { url: 'http://localhost:3041/api/items?user=victim' }))).status, 400);
  assert.equal(calls.length, 0);
});

test('malformed, wrong-media and oversized scan responses fail closed with bounded streaming reads', async t => {
  for (const service of [() => new Response('invalid-json', { headers: { 'content-type': 'application/json' } }), () => new Response('<html>bad response</html>', { headers: { 'content-type': 'text/html' } }), () => new Response('{}', { headers: { 'content-type': 'application/json', 'content-length': '8000001' } }), () => new Response(new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(8_000_001)); controller.close(); } }), { headers: { 'content-type': 'application/json' } }), () => { throw Error('fixture service unavailable'); }]) {
    const calls = fixture(t, { service });
    const response = await routes.GET(request());
    assert.equal(response.status, 502);
    assert.equal(calls.length, 2);
    assert.equal((await response.text()).includes('server-only-product-secret'), false);
  }
});

test('a stalled response body is cancelled within the explicit read deadline', async () => {
  let cancelled = false;
  const response = new Response(new ReadableStream({ cancel() { cancelled = true; } }));
  await assert.rejects(security.boundedText(response, 1024, 20), /timed out/);
  assert.equal(cancelled, true);
});
