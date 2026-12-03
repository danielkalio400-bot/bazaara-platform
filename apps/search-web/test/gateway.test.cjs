const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { createRequire } = require('node:module');
const requireApp = createRequire(path.resolve(__dirname, '../package.json'));
const ts = requireApp('typescript');
const { NextRequest } = requireApp('next/server');

function moduleFor(file, fetch, dependencies = {}, environment = {}) {
  const code = ts.transpileModule(fs.readFileSync(path.resolve(__dirname, file), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, require: name => dependencies[name] ?? requireApp(name), process: { env: environment }, fetch, URL, AbortSignal, Response, TextDecoder, Uint8Array, Number, Error, TypeError });
  return exports;
}
function gateway(fetch, environment) { return moduleFor('../app/api/search/_gateway.ts', fetch, {}, environment); }
function capabilities(fetch, environment) { return moduleFor('../app/api/platform-capabilities/route.ts', fetch, { '../search/_gateway': gateway(fetch) }, environment); }

test('Search forwards the selected source, but never caller identity or cookies', async () => {
  let captured;
  const api = gateway(async (url, init) => { captured = { url, init }; return Response.json({ results: [] }); });
  const response = await api.proxySearch(new NextRequest('http://localhost:3020/api/search?q=atlas&source=ecosystem', { headers: { cookie: 'bazid_session=private', authorization: 'Bearer private', 'x-user-id': 'victim' } }), '/v1/search');
  assert.equal(response.status, 200);
  assert.equal(captured.url.searchParams.get('source'), 'ecosystem');
  assert.equal(captured.url.origin, 'http://127.0.0.1:4020');
  assert.deepEqual(Object.keys(captured.init.headers), ['Accept']);
  assert.equal(captured.init.redirect, 'error');
  assert.equal(response.headers.get('cache-control'), 'no-store, private');
});

test('Unknown identity parameters and status queries are rejected before connecting', async () => {
  let calls = 0; const api = gateway(async () => { calls++; throw Error('unreachable'); });
  for (const [query, route] of [['q=atlas&ownerId=victim', '/v1/search'], ['q=private', '/v1/status']]) {
    assert.equal((await api.proxySearch(new NextRequest(`http://localhost:3020/api/search?${query}`), route)).status, 400);
  }
  assert.equal(calls, 0);
});

test('Search bounds upstream bytes even with absent or false Content-Length', async () => {
  for (const contentLength of [undefined, '1']) {
    let reads = 0, cancelled = false;
    const stream = new ReadableStream({ pull(controller) { reads++; controller.enqueue(new Uint8Array(500_000)); }, cancel() { cancelled = true; } }, { highWaterMark: 0 });
    const headers = { 'content-type': 'application/json' }; if (contentLength) headers['content-length'] = contentLength;
    const api = gateway(async () => new Response(stream, { headers }));
    const response = await api.proxySearch(new NextRequest('http://localhost:3020/api/search?q=atlas'), '/v1/search');
    assert.equal(response.status, 502); assert.equal(reads, 5); assert.equal(cancelled, true);
  }
});

test('Search cancellation reaches the pending upstream request', async () => {
  const controller = new AbortController(); let connected; const ready = new Promise(resolve => connected = resolve); let signal;
  const api = gateway(async (_, options) => { signal = options.signal; connected(); return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true })); });
  const task = api.proxySearch(new NextRequest('http://localhost:3020/api/search?q=atlas', { signal: controller.signal }), '/v1/search');
  await ready; controller.abort(); assert.equal((await task).status, 504); assert.equal(signal.aborted, true);
});

test('Public capability bridge removes private service context and configuration', async () => {
  let captured;
  const api = capabilities(async (url, options) => { captured = { url, options }; return Response.json({ ready: true, release: 'ecosystem-v16', secret: 'never-return', keys: { private: 'never-return' }, capabilities: [{ id: 'nova.generate', status: 'not_configured', endpoint: 'https://internal.example', owner: 'private' }, { id: 'invalid', status: 'secret' }] }); });
  const response = await api.GET(new NextRequest('http://localhost:3020/api/platform-capabilities', { headers: { cookie: 'private', authorization: 'private' } }));
  assert.equal(response.status, 200); const data = await response.json();
  assert.deepEqual(data.capabilities, [{ id: 'nova.generate', status: 'not_configured' }]);
  assert.equal(data.secret, undefined); assert.equal(data.keys, undefined);
  assert.equal(captured.url.href, 'http://127.0.0.1:4032/v1/capabilities');
  assert.deepEqual(Object.keys(captured.options.headers), ['Accept']);
});

test('Capability bridge rejects query parameters and invalid configured origins', async () => {
  let calls = 0; const fetch = async () => { calls++; throw Error('unreachable'); };
  assert.equal((await capabilities(fetch).GET(new NextRequest('http://localhost:3020/api/platform-capabilities?q=private'))).status, 400);
  for (const origin of ['http://untrusted.example', 'https://user:password@example.com', 'http://localhost:4032/path']) {
    assert.equal((await capabilities(fetch, { BAZAARA_ECOSYSTEM_API_ORIGIN: origin }).GET(new NextRequest('http://localhost:3020/api/platform-capabilities'))).status, 503);
  }
  assert.equal(calls, 0);
});

test('Capability bridge bounds public registry responses without trusting length', async () => {
  let reads = 0, cancelled = false;
  const api = capabilities(async () => new Response(new ReadableStream({ pull(controller) { reads++; controller.enqueue(new Uint8Array(100_000)); }, cancel() { cancelled = true; } }, { highWaterMark: 0 }), { headers: { 'content-type': 'application/json', 'content-length': '1' } }));
  assert.equal((await api.GET(new NextRequest('http://localhost:3020/api/platform-capabilities'))).status, 503);
  assert.equal(reads, 3); assert.equal(cancelled, true);
});
