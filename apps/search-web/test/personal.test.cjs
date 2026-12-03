const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { createRequire } = require('node:module');
const requireApp = createRequire(path.resolve(__dirname, '../package.json'));
const ts = requireApp('typescript');
const { NextRequest } = requireApp('next/server');
const key = 'private-test-only-key-over-32bytes';
const environment = { BAZAARA_PRIVATE_SEARCH_KEY: key };
function moduleFor(file, fetch, dependencies = {}, env = environment) {
  const code = ts.transpileModule(fs.readFileSync(path.resolve(__dirname, file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, require: name => dependencies[name] ?? requireApp(name), process: { env }, fetch, URL, URLSearchParams, AbortSignal, Response, TextDecoder, Uint8Array, Number, Error, TypeError, Set, Map });
  return exports;
}
function personal(fetch, env = environment) {
  const gateway = moduleFor('../app/api/search/_gateway.ts', fetch, {}, env);
  return moduleFor('../app/api/search/_personal.ts', fetch, { './_gateway': gateway }, env);
}
function request(input = { q: 'confidential', source: 'personal' }, override = {}) {
  return new NextRequest(override.url ?? 'http://localhost:3020/api/search', { method: override.method ?? 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:3020', Cookie: 'bazid_session=current-session; analytics=not-forwarded', ...override.headers },
    ...(override.method === 'GET' ? {} : { body: override.body ?? JSON.stringify(input) }), ...(override.signal ? { signal: override.signal } : {}), ...(override.duplex ? { duplex: override.duplex } : {}) });
}
function owned(override = {}) {
  return { scope: 'private', source: 'bazaara_index', page: 1, count: 10, total: 1, retrievedAt: '2026-10-08T10:00:00Z',
    results: [{ scope: 'private', source: 'bazaara_index', url: 'https://personal.example/record', title: 'Authorized record', snippet: 'Owner-only excerpt', thumbnail: 'https://unrelated.example/image', ownerId: 'user-real', tenantId: 'personal:user-real' }],
    didYouMean: 'public-suggestion', relatedQueries: ['public-related-query'], modules: { quickAnswer: { answer: 'must not surface' } }, ...override };
}
test('personal POST derives owner and namespace from current BazID, forwards only selected cookie, and strips public enrichment', async () => {
  const calls = [];
  const api = personal(async (url, init) => {
    calls.push({ url, init });
    return Response.json(calls.length === 1 ? { user: { id: 'user-real', emails: [{ email: 'not-returned@example.org' }] } } : owned());
  });
  const response = await api.proxyPersonalSearch(request(undefined, { headers: { Authorization: 'Bearer caller-key', 'x-bazaara-user': 'victim', 'x-bazaara-owner-id': 'victim', 'x-bazaara-tenant-id': 'workspace:victim' } }));
  assert.equal(response.status, 200); const data = await response.json();
  assert.equal(calls.length, 2); assert.equal(calls[0].url.href, 'http://127.0.0.1:4000/v1/bazid/me');
  assert.deepEqual(Object.keys(calls[0].init.headers).sort(), ['Accept', 'Cookie']); assert.equal(calls[0].init.headers.Cookie, 'bazid_session=current-session');
  assert.equal(calls[1].url.pathname, '/v1/private/search'); assert.equal(calls[1].url.searchParams.get('incognito'), '1'); assert.equal(calls[1].url.searchParams.get('logQuery'), 'false');
  assert.equal(calls[1].url.searchParams.get('ownerId'), null); assert.equal(calls[1].init.headers['x-bazaara-owner-id'], 'user-real'); assert.equal(calls[1].init.headers['x-bazaara-tenant-id'], 'personal:user-real');
  assert.equal(calls[1].init.headers.Authorization, `Bearer ${key}`); assert.equal(calls[1].init.headers.Cookie, undefined);
  assert.equal(data.results[0].provenance.kind, 'owned-private-index'); assert.equal(data.results[0].thumbnail, null); assert.equal(data.results[0].ownerId, undefined);
  assert.deepEqual(data.relatedQueries, []); assert.equal(data.correctedQuery, null); assert.equal(data.quickAnswer, null); assert.equal(data.sourceStatus.fallbackUsed, false);
  assert.equal(JSON.stringify(data).includes(key), false); assert.equal(JSON.stringify(data).includes('not-returned@example.org'), false);
  assert.equal(response.headers.get('cache-control'), 'no-store, private'); assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
});
test('identity parameters, cross-origin requests, query URLs and GET personal queries fail before any upstream call', async () => {
  let calls = 0; const api = personal(async () => { calls++; throw Error('must not connect'); });
  for (const name of ['ownerId', 'tenantId', 'workspace', 'userId', 'identity', 'logQuery', 'url']) assert.equal((await api.proxyPersonalSearch(request({ q: 'secret', source: 'personal', [name]: 'victim' }))).status, 400);
  assert.equal((await api.proxyPersonalSearch(request(undefined, { headers: { Origin: 'https://attacker.example' } }))).status, 403);
  assert.equal((await api.proxyPersonalSearch(request(undefined, { headers: { Origin: '' } }))).status, 403);
  assert.equal((await api.proxyPersonalSearch(request(undefined, { url: 'http://localhost:3020/api/search?q=secret' }))).status, 400);
  const get = await api.proxyPersonalSearch(request(undefined, { method: 'GET', url: 'http://localhost:3020/api/search?source=personal&q=secret' })); assert.equal(get.status, 405); assert.equal(get.headers.get('allow'), 'POST');
  assert.equal(calls, 0);
});
test('missing/ambiguous sessions, missing keys and malformed operator origins fail closed', async () => {
  let calls = 0; const fetch = async () => { calls++; throw Error('must not connect'); };
  assert.equal((await personal(fetch).proxyPersonalSearch(request(undefined, { headers: { Cookie: 'other=only' } }))).status, 401);
  assert.equal((await personal(fetch).proxyPersonalSearch(request(undefined, { headers: { Cookie: 'bazid_session=one; bazid_session=two' } }))).status, 401);
  assert.equal((await personal(fetch, {}).proxyPersonalSearch(request())).status, 503);
  for (const env of [{ BAZAARA_PRIVATE_SEARCH_KEY: 'weak' }, { ...environment, BAZID_API_ORIGIN: 'http://external.example' }, { ...environment, BAZAARA_SEARCH_ENGINE_ORIGIN: 'https://secret:token@private.example' }, { ...environment, BAZID_API_ORIGIN: 'http://localhost:4000/arbitrary/path' }]) {
    const api = personal(fetch, env); assert.equal((await api.proxyPersonalSearch(request())).status, 503); assert.equal(api.personalSearchConfigurationStatus().configured, false);
  }
  assert.equal(calls, 0);
});
test('valid selected custom cookie is authenticated fresh per request, and revoked/malformed identity never reaches index', async () => {
  for (const identity of [{ status: 401, data: { error: 'revoked' } }, { status: 403, data: { error: 'expired' } }, { status: 200, data: { user: { id: 'evil\r\nheader' } } }, { status: 200, data: { id: 'legacy-unverified-user' } }, { status: 500, data: { error: key } }]) {
    let calls = 0; const api = personal(async (_url, init) => { calls++; assert.equal(init.headers.Cookie, 'custom_session=current'); return Response.json(identity.data, { status: identity.status }); }, { ...environment, BAZID_COOKIE_NAME: 'custom_session' });
    const response = await api.proxyPersonalSearch(request(undefined, { headers: { Cookie: 'custom_session=current; bazid_session=not-used' } }));
    assert.equal(calls, 1); assert.equal(response.status, identity.status === 401 || identity.status === 403 ? 401 : identity.status === 500 ? 503 : 502); assert.equal(JSON.stringify(await response.json()).includes(key), false);
  }
});
test('legacy, mixed public, wrong owner, wrong tenant, unsafe links and malformed pagination are rejected wholesale', async () => {
  const bad = [owned({ scope: 'public' }), owned({ scope: undefined }), owned({ results: undefined }), owned({ results: [{ scope: 'public', url: 'https://public.example' }] }),
    owned({ results: [{ scope: 'private', ownerId: 'victim', url: 'https://private.example' }] }), owned({ results: [{ scope: 'private', tenantId: 'workspace:victim', url: 'https://private.example' }] }),
    owned({ results: [{ scope: 'private', url: 'javascript:alert(1)' }] }), owned({ page: 2 }), owned({ total: 'one' }), owned({ privateContext: { ownerId: 'victim', tenantId: 'personal:victim' } })];
  for (const payload of bad) { let calls = 0; const api = personal(async () => Response.json(++calls === 1 ? { user: { id: 'user-real' } } : payload)); const response = await api.proxyPersonalSearch(request()); assert.equal(response.status, 502); assert.equal((await response.json()).results, undefined); }
});
test('private query fields are bounded and validated; non-public sources and unsupported images do not connect', async () => {
  let calls = 0; const api = personal(async () => { calls++; throw Error('must not connect'); });
  for (const input of [{ q: 'secret', source: 'auto' }, { q: 'secret', source: 'personal', category: 'images' }, { q: 'x'.repeat(513), source: 'personal' }, { q: 'secret', source: 'personal', page: '0' }, { q: 'secret', source: 'personal', after: '2026-02-31' }, { q: 'secret', source: 'personal', safe: 'unsafe' }, { q: 'secret', source: 'personal', site: 'https://attacker.example/path' }]) assert.equal((await api.proxyPersonalSearch(request(input))).status, 400);
  assert.equal((await api.proxyPersonalSearch(request({}, { body: '{invalid' }))).status, 400);
  assert.equal((await api.proxyPersonalSearch(request({}, { body: '[]' }))).status, 400);
  assert.equal((await api.proxyPersonalSearch(request({}, { body: JSON.stringify({ q: 'z'.repeat(9000), source: 'personal' }), headers: { 'Content-Length': '1' } }))).status, 413);
  assert.equal(calls, 0);
});
test('identity and index JSON streams are bounded without trusting declared length', async () => {
  for (const stage of ['identity', 'index']) {
    let calls = 0, reads = 0, cancelled = false;
    const api = personal(async () => {
      calls++; if (stage === 'index' && calls === 1) return Response.json({ user: { id: 'user-real' } });
      return new Response(new ReadableStream({ pull(controller) { reads++; controller.enqueue(new Uint8Array(100000)); }, cancel() { cancelled = true; } }, { highWaterMark: 0 }), { headers: { 'content-type': 'application/json', 'content-length': '1' } });
    });
    const response = await api.proxyPersonalSearch(request()); assert.equal(response.status, 502); assert.equal(cancelled, true); assert.equal(reads, stage === 'identity' ? 1 : 6);
  }
});
test('request cancellation reaches identity verification and the authenticated private index', async () => {
  for (const stage of ['identity', 'index']) {
    const controller = new AbortController(); let reached; const ready = new Promise(resolve => reached = resolve); let calls = 0, receivedSignal;
    const api = personal(async (_url, init) => { calls++; if (stage === 'index' && calls === 1) return Response.json({ user: { id: 'user-real' } }); receivedSignal = init.signal; reached(); return new Promise((_resolve, reject) => init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true })); });
    const task = api.proxyPersonalSearch(request(undefined, { signal: controller.signal })); await ready; controller.abort();
    assert.equal((await task).status, 504); assert.equal(receivedSignal.aborted, true); assert.equal(calls, stage === 'identity' ? 1 : 2);
  }
});
test('private engine key errors and outages never retry a public or external provider', async () => {
  for (const status of [401, 403, 404, 500, 503, 429]) {
    let calls = 0; const api = personal(async url => { calls++; assert.ok(['4000', '4030'].includes(url.port)); return Response.json(calls === 1 ? { user: { id: 'user-real' } } : { error: `do not expose ${key}` }, { status: calls === 1 ? 200 : status }); });
    const response = await api.proxyPersonalSearch(request()); assert.equal(response.status, status === 429 ? 429 : 503); assert.equal(calls, 2); assert.equal(JSON.stringify(await response.json()).includes(key), false);
  }
});
test('automatic language does not exclude owner records and a genuine empty private index stays empty', async () => {
  let calls = 0;
  const api = personal(async (url) => {
    calls++;
    if (calls === 1) return Response.json({ user: { id: 'user-real' } });
    assert.equal(url.searchParams.has('language'), false);
    return Response.json(owned({ total: 0, results: [] }));
  });
  const response = await api.proxyPersonalSearch(request({ q: 'private term', source: 'personal', language: 'auto' }));
  assert.equal(response.status, 200); const data = await response.json(); assert.deepEqual(data.results, []); assert.equal(data.total, 0); assert.equal(data.hasMore, false); assert.equal(calls, 2);
});
test('same-origin honors actual Host despite Next canonical URL, without trusting forwarded hosts', async () => {
  let calls = 0;
  const api = personal(async () => { calls++; return Response.json(calls % 2 === 1 ? { user: { id: 'user-real' } } : owned()); });
  const canonical = request(undefined, { headers: { Host: '127.0.0.1:3020', Origin: 'http://127.0.0.1:3020' } });
  assert.equal(canonical.url, 'http://localhost:3020/api/search');
  assert.equal((await api.proxyPersonalSearch(canonical)).status, 200); assert.equal(calls, 2);
  for (const headers of [
    { Host: '127.0.0.1:3020', Origin: 'http://localhost:3020' },
    { Host: 'localhost:3020', Origin: 'http://127.0.0.1:3020', 'x-forwarded-host': '127.0.0.1:3020' },
    { Origin: 'https://attacker.example', 'x-forwarded-host': 'attacker.example', 'x-forwarded-proto': 'https' },
    { Host: 'localhost:3020,attacker.example', Origin: 'http://localhost:3020' },
    { Host: 'localhost:3020/path', Origin: 'http://localhost:3020' },
  ]) assert.equal((await api.proxyPersonalSearch(request(undefined, { headers }))).status, 403);
  assert.equal(calls, 2);
  // With no Host in a standalone Request, the exact request URL remains the reference.
  assert.equal((await api.proxyPersonalSearch(request())).status, 200); assert.equal(calls, 4);
});
