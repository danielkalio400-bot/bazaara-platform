import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import sharp from 'sharp';

// Runs the complete built application with explicitly labeled image-service fixtures.
// No user image, account, BChat message, or live editing provider is contacted.
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require(process.env.PLAYWRIGHT_MODULE || 'playwright'); }
catch (error) {
  if (process.env.PLAYWRIGHT_MODULE) throw error;
  playwright = require('/opt/codex/runtimes/cua/lib/node_modules/playwright');
}
const { chromium } = playwright;
const app = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const temporary = mkdtempSync(join(tmpdir(), 'bazlens-browser-fixtures-'));
const screenshots = resolve(process.env.BAZLENS_ARTIFACT_DIR || join(tmpdir(), 'bazlens-v17-browser-fixtures'));
mkdirSync(screenshots, { recursive: true });
const pause = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
const sourceColor = [215, 34, 34, 255], editedColor = [34, 68, 215, 255], replacementColor = [46, 169, 92, 255];
const image = (width, height, rgba) => sharp({ create: { width, height, channels: 4, background: { r: rgba[0], g: rgba[1], b: rgba[2], alpha: rgba[3] / 255 } } }).png().toBuffer();
const source = await image(640, 360, sourceColor), edited = await image(640, 360, editedColor), replacement = await image(320, 180, replacementColor);
const wrongSize = await image(20, 15, editedColor), replacementEdited = await image(320, 180, editedColor);
let browser, web, provider, logs = '';

async function selectTab(page, name) {
  const desktop = page.getByRole('navigation', { name: 'BazLenz sections', exact: true });
  const mobile = page.getByRole('navigation', { name: 'BazLenz navigation', exact: true });
  await (await desktop.isVisible() ? desktop : mobile).getByRole('button', { name: name === 'Explore' && !(await desktop.isVisible()) ? 'Home' : name, exact: true }).click();
}
async function upload(page, bytes, name = 'fixture-source.png') {
  await selectTab(page, 'Explore');
  await page.locator('input[type=file]').setInputFiles({ name, mimeType: 'image/png', buffer: bytes });
  await page.getByRole('img', { name: 'Selected image', exact: true }).waitFor();
  await selectTab(page, 'AI Select');
  await page.getByText('Editing service configured', { exact: true }).waitFor();
}
async function waitForCanvas(page, width, height, color, { x = 0, y = 0 } = {}) {
  await page.waitForFunction(({ width, height, color, x, y }) => {
    const canvas = document.querySelector('canvas[aria-label="Draw a selection on your image"]');
    if (!canvas || canvas.width !== width || canvas.height !== height) return false;
    const actual = canvas.getContext('2d').getImageData(x, y, 1, 1).data;
    return color.every((value, index) => actual[index] === value);
  }, { width, height, color, x, y });
  await page.getByRole('button', { name: 'Select full image', exact: true }).waitFor();
}
async function rectangle(page) {
  const summary = page.getByText('Choose rectangle with keyboard', { exact: true });
  if (!(await page.getByLabel('Left in pixels', { exact: true }).isVisible())) await summary.click();
  for (const [label, value] of [['Left', '60'], ['Top', '50'], ['Width', '100'], ['Height', '80']]) await page.getByLabel(label + ' in pixels', { exact: true }).fill(value);
}
const consent = page => page.getByRole('checkbox', { name: 'Send this image and selection to the configured editing service for this action.', exact: true });
const apply = page => page.getByRole('button', { name: 'Apply AI edit', exact: true });
async function exportPixels(page) {
  const event = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export reviewed image', exact: true }).click();
  const download = await event;
  assert.equal(download.suggestedFilename(), 'bazaara-image.png');
  const stream = await download.createReadStream(), chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return sharp(Buffer.concat(chunks)).ensureAlpha().raw().toBuffer();
}
async function releaseDeferred(page, index, bytes) {
  const before = await page.evaluate(() => window.__bazlensFixture.decoded);
  await page.evaluate(({ index, base64 }) => {
    const pending = window.__bazlensFixture.pending[index];
    pending.release(new Response(Uint8Array.from(atob(base64), character => character.charCodeAt(0)), { headers: { 'content-type': 'image/png' } }));
  }, { index, base64: bytes.toString('base64') });
  // Wait for real browser decoding: this proves the stale response was actually consumed.
  await page.waitForFunction(before => window.__bazlensFixture.decoded > before, before);
}

try {
  const providerPosts = [];
  provider = http.createServer(async (request, response) => {
    try {
      assert.equal(request.url, '/fixture-edit');
      assert.equal(request.method, 'POST');
      assert.equal(request.headers.authorization, 'Bearer isolated-browser-fixture-provider-key');
      const chunks = [];
      for await (const chunk of request) chunks.push(chunk);
      providerPosts.push(await new Response(Buffer.concat(chunks), { headers: { 'content-type': request.headers['content-type'] } }).formData());
      response.writeHead(200, { 'content-type': 'image/png' });
      // Deliberately changes the whole image: the real BFF must preserve black-mask pixels.
      response.end(edited);
    } catch {
      response.writeHead(500, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ error: 'Local browser provider fixture failed.' }));
    }
  });
  await new Promise(resolve => provider.listen(0, '127.0.0.1', resolve));
  const providerPort = provider.address().port;
  const reservation = http.createServer();
  await new Promise(resolve => reservation.listen(0, '127.0.0.1', resolve));
  const port = reservation.address().port;
  await new Promise(resolve => reservation.close(resolve));
  const base = 'http://127.0.0.1:' + port;
  const environment = { ...process.env, BAZAARA_NEXT_DIST_DIR: process.env.BAZAARA_NEXT_DIST_DIR || '.next', BAZAARA_IMAGE_EDIT_ENDPOINT: `http://127.0.0.1:${providerPort}/fixture-edit`, BAZAARA_IMAGE_EDIT_API_KEY: 'isolated-browser-fixture-provider-key', BAZAARA_VISION_ENDPOINT: '', BAZAARA_VISION_API_KEY: '', BAZLENS_WEB_ORIGIN: '' };
  web = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'start', '-H', '127.0.0.1', '-p', String(port)], { cwd: app, env: environment, stdio: ['ignore', 'pipe', 'pipe'] });
  for (const output of [web.stdout, web.stderr]) output.on('data', chunk => { logs = (logs + chunk.toString()).slice(-12000); });
  let ready = false;
  for (let attempt = 0; attempt < 150; attempt++) {
    if (web.exitCode !== null) throw new Error('Next exited before browser verification:\n' + logs);
    try { ready = (await fetch(base + '/api/edit', { signal: AbortSignal.timeout(1000) })).ok; } catch {}
    if (ready) break;
    await pause(200);
  }
  assert.ok(ready, 'Built Next app did not become ready:\n' + logs);
  console.log('BazLens built-app browser gate: local PNG and editing-service fixtures only.');
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE || '/usr/bin/chromium', args: ['--no-sandbox'] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  const errors = [], posts = [], unexpectedRequests = [];
  let output = edited, useActualProvider = true;
  await context.addInitScript(() => {
    const nativeFetch = window.fetch.bind(window), nativeDecode = window.createImageBitmap.bind(window);
    const fixture = window.__bazlensFixture = { posts: 0, deferNext: false, pending: [], decoded: 0 };
    window.createImageBitmap = async (...arguments_) => {
      const bitmap = await nativeDecode(...arguments_);
      fixture.decoded++;
      return bitmap;
    };
    window.fetch = (input, options) => {
      const url = new URL(typeof input === 'string' ? input : input.url, location.href);
      if (url.pathname === '/api/edit' && options?.method === 'POST') {
        fixture.posts++;
        if (fixture.deferNext) {
          fixture.deferNext = false;
          // Deliberately ignore abort to exercise generation checks independently.
          return new Promise(release => fixture.pending.push({ release, signal: options.signal }));
        }
      }
      return nativeFetch(input, options);
    };
  });
  await context.route('**/api/edit', async route => {
    if (route.request().method() === 'GET') return route.continue();
    const request = route.request();
    const form = await new Response(request.postDataBuffer(), { headers: { 'content-type': request.headers()['content-type'] } }).formData();
    posts.push(form);
    if (useActualProvider) return route.continue();
    await route.fulfill({ status: 200, contentType: 'image/png', body: output });
  });
  await context.route('**/api/analyze', async route => {
    if (route.request().method() !== 'GET') unexpectedRequests.push('Unexpected analysis upload');
    await route.fulfill({ status: 200, json: { configured: false, fixture: 'browser-local-vision-capabilities' } });
  });
  await context.route('**/*', async route => {
    if (new URL(route.request().url()).origin !== base) {
      unexpectedRequests.push(route.request().url());
      return route.abort();
    }
    await route.fallback();
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base, { waitUntil: 'networkidle', timeout: 60000 });
  assert.equal(await page.locator('body').getAttribute('data-product-release'), 'bazaara-unified-v17');
  await upload(page, source);
  await waitForCanvas(page, 640, 360, sourceColor);
  assert.equal(posts.length, 0);
  assert.equal(await apply(page).isDisabled(), true);
  await rectangle(page);
  assert.equal(await apply(page).isDisabled(), true);
  assert.equal(await page.evaluate(() => window.__bazlensFixture.posts), 0);
  await consent(page).check();
  await page.getByLabel('Describe the result', { exact: true }).fill('Browser fixture: remove the selected detail.');
  assert.equal(await consent(page).isChecked(), false);
  assert.equal(await apply(page).isDisabled(), true);
  await consent(page).check();
  await apply(page).click();
  await page.getByText('AI edit applied. Review the result before exporting.', { exact: true }).waitFor();
  await waitForCanvas(page, 640, 360, sourceColor);
  await waitForCanvas(page, 640, 360, editedColor, { x: 100, y: 80 });
  assert.equal(posts.length, 1);
  const form = posts[0];
  assert.deepEqual([...form.keys()].sort(), ['confirmed', 'image', 'mask', 'operation', 'prompt']);
  assert.equal(form.get('confirmed'), 'true');
  assert.equal(form.get('operation'), 'remove-object');
  assert.equal(form.get('prompt'), 'Browser fixture: remove the selected detail.');
  assert.equal(form.get('image').name, 'selected-source.png');
  for (const key of ['image', 'mask']) {
    assert.equal(form.get(key).type, 'image/png');
    const metadata = await sharp(Buffer.from(await form.get(key).arrayBuffer())).metadata();
    assert.equal(metadata.format, 'png');
    assert.equal(metadata.width, 640);
    assert.equal(metadata.height, 360);
  }
  const maskPixels = await sharp(Buffer.from(await form.get('mask').arrayBuffer())).ensureAlpha().raw().toBuffer();
  assert.deepEqual([...maskPixels.subarray(0, 4)], [0, 0, 0, 255]);
  assert.deepEqual([...maskPixels.subarray((80 * 640 + 100) * 4, (80 * 640 + 100) * 4 + 4)], [255, 255, 255, 255]);
  assert.equal(providerPosts.length, 1);
  assert.deepEqual([...providerPosts[0].keys()].sort(), ['image', 'mask', 'operation', 'prompt', 'scope']);
  assert.equal(providerPosts[0].get('scope'), 'selected-image-only');
  const expected = await sharp(source).ensureAlpha().raw().toBuffer();
  const editedPixels = await sharp(edited).ensureAlpha().raw().toBuffer();
  for (let offset = 0; offset < expected.length; offset += 4) if (maskPixels[offset] === 255) editedPixels.copy(expected, offset, offset, offset + 4);
  assert.deepEqual(await exportPixels(page), expected);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await waitForCanvas(page, 640, 360, sourceColor, { x: 100, y: 80 });
  await page.getByRole('button', { name: 'Redo', exact: true }).click();
  await waitForCanvas(page, 640, 360, editedColor, { x: 100, y: 80 });
  await page.getByRole('button', { name: 'View before', exact: true }).click();
  await waitForCanvas(page, 640, 360, sourceColor, { x: 100, y: 80 });
  assert.equal(await apply(page).isDisabled(), true);
  await page.getByRole('button', { name: 'View after', exact: true }).click();
  await waitForCanvas(page, 640, 360, editedColor, { x: 100, y: 80 });
  await page.getByRole('button', { name: 'Restore original', exact: true }).click();
  await waitForCanvas(page, 640, 360, sourceColor, { x: 100, y: 80 });
  assert.deepEqual(await exportPixels(page), await sharp(source).ensureAlpha().raw().toBuffer());
  console.log('PASS actual 127.0.0.1 BFF/provider roundtrip, consent before upload, decoded multipart mask, untouched-pixel compositing, PNG export and review history.');

  useActualProvider = false;
  await rectangle(page);
  for (const [name, bytes] of [['mismatched dimensions', wrongSize], ['malformed PNG', Buffer.from('browser-fixture-invalid-png')]]) {
    output = bytes;
    await consent(page).check();
    await apply(page).click();
    await page.getByRole('alert').waitFor();
    await apply(page).waitFor();
    await waitForCanvas(page, 640, 360, sourceColor);
    assert.equal(await page.getByRole('button', { name: 'Undo', exact: true }).isDisabled(), true, name);
    assert.equal(await page.getByRole('button', { name: 'Redo', exact: true }).isDisabled(), false, name);
    assert.deepEqual(await exportPixels(page), await sharp(source).ensureAlpha().raw().toBuffer(), name);
  }
  console.log('PASS malformed and wrong-dimension output preserves source pixels and history.');

  await page.evaluate(() => { window.__bazlensFixture.deferNext = true; });
  await consent(page).check();
  await apply(page).click();
  await page.waitForFunction(() => window.__bazlensFixture.pending.length === 1);
  await upload(page, replacement, 'fixture-replacement.png');
  await waitForCanvas(page, 320, 180, replacementColor);
  assert.equal(await page.evaluate(() => window.__bazlensFixture.pending[0].signal.aborted), true);
  await releaseDeferred(page, 0, edited);
  await waitForCanvas(page, 320, 180, replacementColor);
  assert.equal(await page.getByRole('button', { name: 'Undo', exact: true }).isDisabled(), true);
  assert.equal(await page.getByRole('button', { name: 'Redo', exact: true }).isDisabled(), true);
  assert.equal(await page.getByText('AI edit applied. Review the result before exporting.', { exact: true }).count(), 0);
  assert.deepEqual(await exportPixels(page), await sharp(replacement).ensureAlpha().raw().toBuffer());

  await rectangle(page);
  await page.evaluate(() => { window.__bazlensFixture.deferNext = true; });
  await consent(page).check();
  await apply(page).click();
  await page.waitForFunction(() => window.__bazlensFixture.pending.length === 2);
  await selectTab(page, 'Explore');
  await selectTab(page, 'AI Select');
  await waitForCanvas(page, 320, 180, replacementColor);
  assert.equal(await page.evaluate(() => window.__bazlensFixture.pending[1].signal.aborted), true);
  await releaseDeferred(page, 1, replacementEdited);
  await waitForCanvas(page, 320, 180, replacementColor);
  assert.equal(await page.getByRole('button', { name: 'Undo', exact: true }).isDisabled(), true);
  assert.equal(await page.getByRole('button', { name: 'Redo', exact: true }).isDisabled(), true);
  assert.deepEqual(await exportPixels(page), await sharp(replacement).ensureAlpha().raw().toBuffer());
  console.log('PASS aborted responses that still decode cannot overwrite a replacement image or remounted editor history.');

  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.evaluate(() => window.scrollTo(0, 0));
    const geometry = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
    assert.ok(geometry.document <= geometry.viewport + 1 && geometry.body <= geometry.viewport + 1, 'AI Select horizontal overflow: ' + JSON.stringify(geometry));
    await page.screenshot({ path: join(screenshots, 'bazlens-ai-select-fixture-' + width + '.png'), fullPage: true });
    await selectTab(page, 'Explore');
    const exploreWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(exploreWidth <= width + 1, 'Explore horizontal overflow at ' + width);
    await page.screenshot({ path: join(screenshots, 'bazlens-explore-fixture-' + width + '.png'), fullPage: true });
    await selectTab(page, 'AI Select');
    await waitForCanvas(page, 320, 180, replacementColor);
  }
  assert.deepEqual(errors, [], 'Browser runtime errors');
  assert.deepEqual(unexpectedRequests, [], 'Unexpected external or analysis requests');
  console.log('PASS 1440/390/320px responsive views without horizontal overflow or runtime errors.');
  console.log('Fixture screenshots: ' + screenshots);
} catch (error) {
  console.error(logs);
  throw error;
} finally {
  if (browser) await browser.close();
  if (web && web.exitCode === null) {
    web.kill('SIGTERM');
    await Promise.race([new Promise(resolve => web.once('exit', resolve)), pause(5000)]);
    if (web.exitCode === null) web.kill('SIGKILL');
  }
  if (provider) await new Promise(resolve => provider.close(resolve));
  rmSync(temporary, { recursive: true, force: true });
}
