import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readdir, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { GET, POST, DELETE } from '../app/api/marketplace/extensions/[[...path]]/route.ts';
import { createServer as marketplaceServer } from '../../../services/marketplace-api/src/server.mjs';

const listen = server => new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve('http://127.0.0.1:' + server.address().port)));
const close = server => new Promise(resolve => server.close(resolve));

test('Shopping and the legacy service read the same private Marketplace records', async () => {
  const root = await mkdtemp(join(tmpdir(), 'shopping-marketplace-fixture-'));
  const secret = 'isolated-marketplace-test-only-secret';
  process.env.DATA_DIR = root;
  process.env.PRODUCT_INTERNAL_SECRET = secret;
  process.env.MARKETPLACE_INTERNAL_SECRET = secret;
  const identity = createServer((request, response) => {
    const id = request.headers.cookie === 'fixture=one' ? 'fixture-1'
      : request.headers.cookie === 'fixture=two' ? 'fixture-2' : null;
    response.writeHead(id ? 200 : 401, { 'content-type': 'application/json' });
    response.end(JSON.stringify(id ? { user: { id } } : { error: 'unauthorized' }));
  });
  const marketplace = marketplaceServer();
  process.env.PLATFORM_API_ORIGIN = await listen(identity);
  process.env.MARKETPLACE_API_ORIGIN = await listen(marketplace);
  const host = 'http://localhost:3003';
  const request = (method, cookie, origin = host, body) => new Request(host + '/api/marketplace/extensions', {
    method, headers: { origin, ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const params = path => ({ params: Promise.resolve({ path }) });
  try {
    const legacy = await fetch(process.env.MARKETPLACE_API_ORIGIN + '/api/v1/items', {
      method: 'POST', headers: { 'x-bazaara-internal': secret, 'x-bazaara-user': 'fixture-1', 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Legacy fixture' }),
    });
    assert.equal(legacy.status, 201);
    const { item } = await legacy.json();
    assert.equal((await GET(request('GET'), params())).status, 401);
    const response = await GET(request('GET', 'fixture=one'), params());
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.deepEqual((await response.json()).items.map(entry => entry.id), [item.id]);
    assert.deepEqual((await (await GET(request('GET', 'fixture=two'), params())).json()).items, []);
    assert.equal((await POST(request('POST', 'fixture=one', 'https://other.example', { title: 'Denied' }), params())).status, 403);
    assert.equal((await POST(request('POST', 'fixture=one', host, { title: 'Shopping fixture' }), params())).status, 201);
    const readBack = await fetch(process.env.MARKETPLACE_API_ORIGIN + '/api/v1/items', {
      headers: { 'x-bazaara-internal': secret, 'x-bazaara-user': 'fixture-1' },
    });
    assert.equal((await readBack.json()).items.length, 2);
    assert.equal((await DELETE(request('DELETE', 'fixture=two'), params([item.id]))).status, 404);
    assert.equal((await DELETE(request('DELETE', 'fixture=one'), params([item.id]))).status, 200);
  } finally {
    await Promise.all([close(identity), close(marketplace)]);
    for (const entry of await readdir(root)) await unlink(join(root, entry));
    await rmdir(root);
  }
});
