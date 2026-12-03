import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { NextRequest } from 'next/server.js';
import { loadRoute } from './route-loader.mjs';

const route = await loadRoute(new URL('../app/api/edit/route.ts', import.meta.url));
const source = await sharp({ create: { width: 2, height: 2, channels: 4, background: '#d72222' } }).png().toBuffer();
const selected = await sharp(Buffer.from([0, 0, 0, 255, 255, 255, 255, 255, 0, 0, 0, 255, 0, 0, 0, 255]), { raw: { width: 2, height: 2, channels: 4 } }).png().toBuffer();
const empty = await sharp({ create: { width: 2, height: 2, channels: 4, background: '#000000' } }).png().toBuffer();
const result = await sharp({ create: { width: 2, height: 2, channels: 4, background: '#2244d7' } }).png().toBuffer();

function fixture(t, provider = () => new Response(result, { headers: { 'content-type': 'image/png' } })) {
  const previousEndpoint = process.env.BAZAARA_IMAGE_EDIT_ENDPOINT, previousKey = process.env.BAZAARA_IMAGE_EDIT_API_KEY, originalFetch = globalThis.fetch, calls = [];
  process.env.BAZAARA_IMAGE_EDIT_ENDPOINT = 'https://trusted-provider.test/edit';
  process.env.BAZAARA_IMAGE_EDIT_API_KEY = 'server-only-provider-secret';
  globalThis.fetch = async (url, options) => { calls.push({ url: String(url), options }); return provider(url, options); };
  t.after(() => { globalThis.fetch = originalFetch; if (previousEndpoint === undefined) delete process.env.BAZAARA_IMAGE_EDIT_ENDPOINT; else process.env.BAZAARA_IMAGE_EDIT_ENDPOINT = previousEndpoint; if (previousKey === undefined) delete process.env.BAZAARA_IMAGE_EDIT_API_KEY; else process.env.BAZAARA_IMAGE_EDIT_API_KEY = previousKey; });
  return calls;
}
function request({ image = source, imageType = 'image/png', mask = selected, confirmed = 'true', operation = 'remove-object', prompt = 'Remove the selected object.', origin = 'https://bazlenz.test', host = 'bazlenz.test', url = 'https://bazlenz.test/api/edit', extraHeaders = {}, fields = {} } = {}) {
  const form = new FormData();
  form.append('image', new File([image], 'private-source.png', { type: imageType }));
  form.append('mask', new File([mask], 'selection.png', { type: 'image/png' }));
  form.append('operation', operation);
  form.append('prompt', prompt);
  if (confirmed !== null) form.append('confirmed', confirmed);
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  const headers = { ...extraHeaders }; if (host !== null) headers.host = host; if (origin !== null) headers.origin = origin;
  return new NextRequest(url, { method: 'POST', body: form, headers });
}

// These checks execute the actual Next route with a captured provider boundary.
// No live provider, token, user image, or BChat content is used.
test('configuration fails closed and never exposes provider URL or token', async t => {
  const calls = fixture(t);
  for (const value of ['', 'http://public-provider.test/edit', 'https://user:password@trusted-provider.test/edit', 'https://trusted-provider.test/edit#secret', 'file:///private']) {
    process.env.BAZAARA_IMAGE_EDIT_ENDPOINT = value;
    assert.equal((await route.GET()).status, 200);
    assert.equal((await (await route.GET()).json()).configured, false);
    const response = await route.POST(request());
    assert.equal(response.status, 503);
    const raw = await response.text();
    assert.equal(raw.includes('server-only-provider-secret'), false);
    assert.equal(raw.includes(value) && value.length > 0, false);
  }
  process.env.BAZAARA_IMAGE_EDIT_ENDPOINT = 'http://127.0.0.1:7777/edit';
  assert.equal((await (await route.GET()).json()).configured, true);
  assert.equal(calls.length, 0);
});

test('same-origin explicit consent is required before any image leaves the route', async t => {
  const calls = fixture(t);
  for (const change of [{ origin: null }, { origin: 'https://another-site.test' }]) assert.equal((await route.POST(request(change))).status, 403);
  for (const change of [{ confirmed: null }, { confirmed: 'false' }, { operation: 'imaginary-edit' }, { prompt: 'x'.repeat(1001) }, { fields: { bchatMessage: 'private message should never be forwarded' } }]) assert.equal((await route.POST(request(change))).status, 400);
  assert.equal(calls.length, 0);
});

test('canonicalized Next localhost URLs accept the actual 127.0.0.1 browser origin and reject forwarded-host spoofing', async t => {
  const calls = fixture(t);
  const local = { url: 'http://localhost:3041/api/edit', host: '127.0.0.1:3041', origin: 'http://127.0.0.1:3041' };
  assert.equal((await route.POST(request(local))).status, 200);
  for (const change of [{ host: null }, { host: '127.0.0.1:3041@attacker.test' }, { extraHeaders: { 'sec-fetch-site': 'cross-site' } }, { origin: 'https://attacker.test', extraHeaders: { 'x-forwarded-host': 'attacker.test', 'x-forwarded-proto': 'https' } }]) assert.equal((await route.POST(request({ ...local, ...change }))).status, 403);
  assert.equal(calls.length, 1);
});

test('actual image decoding, matching dimensions and nonempty grayscale selection precede provider calls', async t => {
  const calls = fixture(t);
  const wrongSize = await sharp({ create: { width: 3, height: 2, channels: 4, background: '#ffffff' } }).png().toBuffer();
  const colored = await sharp({ create: { width: 2, height: 2, channels: 4, background: '#ff0000' } }).png().toBuffer();
  const transparent = await sharp({ create: { width: 2, height: 2, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 0 } } }).png().toBuffer();
  for (const change of [{ image: Buffer.from('sensitive arbitrary text') }, { image: source.subarray(0, 33) }, { imageType: 'image/jpeg' }, { mask: Buffer.from('not a png mask') }, { mask: empty }, { mask: wrongSize }, { mask: colored }, { mask: transparent }]) assert.equal((await route.POST(request(change))).status, 400);
  assert.equal(calls.length, 0);
});

test('upload bounds apply to streaming bodies even when content-length is absent', async t => {
  const calls = fixture(t);
  const oversized = new NextRequest('https://bazlenz.test/api/edit', { method: 'POST', body: new ReadableStream({ start(controller) { for (let i = 0; i < 18; i++) controller.enqueue(new Uint8Array(1_000_000)); controller.close(); } }), duplex: 'half', headers: { host: 'bazlenz.test', origin: 'https://bazlenz.test', 'content-type': 'multipart/form-data; boundary=test' } });
  assert.equal((await route.POST(oversized)).status, 413);
  assert.equal(calls.length, 0);
});

test('approved edits forward only the selected image protocol and keep bearer tokens server-side', async t => {
  const calls = fixture(t);
  const response = await route.POST(request());
  assert.equal(response.status, 200);
  assert.equal(calls.length, 1);
  const call = calls[0];
  assert.equal(call.url, 'https://trusted-provider.test/edit');
  assert.equal(call.options.headers.Authorization, 'Bearer server-only-provider-secret');
  assert.equal(call.options.redirect, 'error');
  assert.equal(call.options.cache, 'no-store');
  assert.equal(call.options.signal instanceof AbortSignal, true);
  assert.deepEqual([...call.options.body.keys()].sort(), ['image', 'mask', 'operation', 'prompt', 'scope']);
  assert.equal(call.options.body.get('scope'), 'selected-image-only');
  assert.equal(call.options.body.get('operation'), 'remove-object');
  assert.equal(call.options.body.get('image').name, 'selected-source');
  assert.equal(call.options.body.get('image').type, 'image/png');
  assert.equal(call.options.body.get('mask').type, 'image/png');
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await sharp(Buffer.from(await response.arrayBuffer())).metadata()).width, 2);
});

test('every edit operation keeps unselected pixels even when the provider changes the entire image', async t => {
  const calls = fixture(t);
  const original = await sharp(source).ensureAlpha().raw().toBuffer();
  const provider = await sharp(result).ensureAlpha().raw().toBuffer();
  const { operations } = await (await route.GET()).json();
  for (const operation of operations) {
    const response = await route.POST(request({ operation }));
    assert.equal(response.status, 200, operation);
    assert.equal(response.headers.get('content-type'), 'image/png');
    const actual = await sharp(Buffer.from(await response.arrayBuffer())).ensureAlpha().raw().toBuffer();
    for (let offset = 0; offset < original.length; offset += 4) {
      assert.deepEqual(actual.subarray(offset, offset + 4), (offset === 4 ? provider : original).subarray(offset, offset + 4), `${operation}, pixel ${offset / 4}`);
    }
  }
  assert.equal(calls.length, operations.length);
});

test('JPEG input is normalized losslessly and keeps its decoded unselected pixels', async t => {
  const calls = fixture(t);
  const jpeg = await sharp(Buffer.from([210, 10, 30, 10, 200, 60, 40, 80, 230, 180, 100, 50]), { raw: { width: 2, height: 2, channels: 3 } }).jpeg({ quality: 83, chromaSubsampling: '4:4:4' }).toBuffer();
  const original = await sharp(jpeg).ensureAlpha().raw().toBuffer();
  const response = await route.POST(request({ image: jpeg, imageType: 'image/jpeg' }));
  assert.equal(response.status, 200);
  const forwarded = calls[0].options.body.get('image');
  assert.equal(forwarded.type, 'image/png');
  assert.deepEqual(await sharp(Buffer.from(await forwarded.arrayBuffer())).ensureAlpha().raw().toBuffer(), original);
  const actual = await sharp(Buffer.from(await response.arrayBuffer())).ensureAlpha().raw().toBuffer();
  for (const offset of [0, 8, 12]) assert.deepEqual(actual.subarray(offset, offset + 4), original.subarray(offset, offset + 4));
});

test('feathered selection handles provider transparency without coloring unselected pixels', async t => {
  const translucentResult = await sharp({ create: { width: 2, height: 2, channels: 4, background: { r: 34, g: 68, b: 215, alpha: 0 } } }).png().toBuffer();
  fixture(t, () => new Response(translucentResult, { headers: { 'content-type': 'image/png' } }));
  const feathered = await sharp(Buffer.from([0, 0, 0, 255, 128, 128, 128, 255, 255, 255, 255, 255, 0, 0, 0, 255]), { raw: { width: 2, height: 2, channels: 4 } }).png().toBuffer();
  const response = await route.POST(request({ mask: feathered, operation: 'remove-background' }));
  assert.equal(response.status, 200);
  const actual = await sharp(Buffer.from(await response.arrayBuffer())).ensureAlpha().raw().toBuffer();
  assert.deepEqual([...actual.subarray(0, 4)], [215, 34, 34, 255]);
  assert.deepEqual([...actual.subarray(4, 8)], [215, 34, 34, 127]);
  assert.equal(actual[11], 0);
  assert.deepEqual([...actual.subarray(12, 16)], [215, 34, 34, 255]);
});

test('valid WebP provider output and unchanged results remain supported', async t => {
  const webp = await sharp(result).webp({ lossless: true }).toBuffer();
  const calls = fixture(t, () => new Response(webp, { headers: { 'content-type': 'image/webp' } }));
  const response = await route.POST(request());
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/png');
  globalThis.fetch = async () => new Response(source, { headers: { 'content-type': 'image/png' } });
  const unchanged = await route.POST(request());
  assert.equal(unchanged.status, 200);
  assert.deepEqual(await sharp(Buffer.from(await unchanged.arrayBuffer())).ensureAlpha().raw().toBuffer(), await sharp(source).ensureAlpha().raw().toBuffer());
  assert.equal(calls.length, 1);
});

test('provider failures, wrong MIME, truncated images and changed dimensions preserve the original', async t => {
  const calls = fixture(t);
  const wrongSize = await sharp({ create: { width: 3, height: 3, channels: 4, background: '#2244d7' } }).png().toBuffer();
  for (const value of [() => { throw new Error('provider unavailable'); }, () => new Response(result, { status: 503, headers: { 'content-type': 'image/png' } }), () => new Response('<script>malformed</script>', { headers: { 'content-type': 'image/svg+xml' } }), () => new Response(result.subarray(0, 33), { headers: { 'content-type': 'image/png' } }), () => new Response(wrongSize, { headers: { 'content-type': 'image/png' } })]) {
    globalThis.fetch = async (url, options) => { calls.push({ url: String(url), options }); return value(); };
    const response = await route.POST(request());
    assert.equal(response.status, 502);
    assert.equal((await response.json()).message.toLowerCase().includes('preserved'), true);
  }
  assert.equal(calls.length, 5);
});

test('provider response streaming limit cannot be bypassed by omitting content-length', async t => {
  fixture(t, () => new Response(new ReadableStream({ start(controller) { for (let i = 0; i < 17; i++) controller.enqueue(new Uint8Array(1_000_000)); controller.close(); } }), { headers: { 'content-type': 'image/png' } }));
  assert.equal((await route.POST(request())).status, 502);
});
