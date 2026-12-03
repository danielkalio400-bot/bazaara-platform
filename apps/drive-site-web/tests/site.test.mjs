import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const file = path => readFileSync(join(root, path), 'utf8');

test('account-sourced Bazaara logo and favicon assets are present', () => {
  for (const p of ['public/bazaara-brand.png', 'public/bazaara-mark.png', 'app/icon.png']) {
    assert.ok(existsSync(join(root, p)), p);
  }
  assert.match(file('components/Logo.tsx'), /bazaara-mark\.png/);
});

test('public landing and required routes are present', () => {
  for (const p of ['app/page.tsx','app/riders/page.tsx','app/drivers/page.tsx','app/safety/page.tsx','app/download/page.tsx','app/about/page.tsx','app/achievements/page.tsx','app/help/page.tsx','app/legal/page.tsx','app/legal/[slug]/page.tsx']) assert.ok(existsSync(join(root,p)),p);
  assert.match(file('app/page.tsx'), /Your city/);
  assert.match(file('app/page.tsx'), /Travellers/);
  assert.match(file('app/drivers/page.tsx'), /2005/);
});

test('safety design and planned fees are clearly stated', () => {
  assert.match(file('app/safety/page.tsx'), /drop-off PIN/);
  assert.match(file('app/riders/page.tsx'), /₦1,500/);
  assert.match(file('lib/legalContent.ts'), /not effective/);
});

test('download links are not invented and legal pages are noindex by default', () => {
  assert.doesNotMatch(file('lib/site.ts'), /NEXT_PUBLIC_(RIDER|DRIVER)_(ANDROID|IOS)_URL/);
  assert.match(file('app/download/page.tsx'), /No verified public release for this market/);
  assert.match(file('app/layout.tsx'), /index: false/);
  assert.match(file('app/legal/[slug]/page.tsx'), /index:\s*false/);
});

test('site is isolated and does not contain mutation commands', () => {
  for (const p of ['app/page.tsx','app/drivers/page.tsx','app/riders/page.tsx','components/Navigation.tsx']) {
    const content = file(p);
    assert.doesNotMatch(content, /git push|prisma migrate|deploy_app|appdeploy/i, p);
  }
});


test('editorial homepage includes core Bazaara journey sections and original illustration', () => {
  const home = file('app/page.tsx');
  for (const phrase of ['OUR RIDE OPTIONS','THE RIDER APP','SAFETY MATTERS','DRIVE AND EARN','GET THE APP','LATEST FROM DRIVE']) assert.ok(home.includes(phrase),phrase);
  assert.ok(existsSync(join(root,'public/drive-city-illustration.svg')));
  assert.match(file('app/layout.tsx'),/bolt-structure\.css/);
});

test('public homepage has original identity and does not import competitor assets', () => {
  const home = file('app/page.tsx');
  const stylesheet = file('app/bolt-structure.css');
  assert.match(home,/Bazaara Drive/);
  assert.doesNotMatch(home + stylesheet, /https?:\/\/[^\s'\"]*bolt\.eu|assets\.cms\.bolt/i);
});
