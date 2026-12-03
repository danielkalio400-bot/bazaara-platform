import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const source = fs.readFileSync(new URL('../lib/products.ts', import.meta.url), 'utf8');
const entries = [...source.matchAll(/\{id:'([^']+)',name:'([^']+)'/g)].map(([, id, name]) => ({ id, name }));

test('Workspace exposes the deduplicated 90-app portfolio', () => {
  assert.equal(entries.length, 90);
  assert.equal(new Set(entries.map(entry => entry.id)).size, 90);
  assert.deepEqual(entries.slice(81), [
    { id: 'gov', name: 'Gov' },
    { id: 'events', name: 'Events' },
    { id: 'support', name: 'Support' },
    { id: 'sign', name: 'Sign' },
    { id: 'authenticator', name: 'Authenticator' },
    { id: 'video', name: 'Video' },
    { id: 'keyboard', name: 'BBoard' },
    { id: 'voice', name: 'Voice' },
    { id: 'tfm', name: 'TFM — Task Force Mobile' },
  ]);
});

test('the portfolio has no duplicate destinations and includes BazForum', async () => {
  const { products } = await import('../lib/products.ts');
  const destinations = products.filter(product => product.href && product.href !== '/').map(product => product.href.toLowerCase());
  assert.equal(new Set(destinations).size, destinations.length);
  assert.equal(products.find(product => product.id === 'bazforum')?.href, 'http://localhost:3016');
  assert.equal(products.some(product => product.id === 'bcloud-drive'), false);
  assert.equal(products.some(product => product.id === 'bazchat'), false);
  assert.equal(products.some(product => product.id === 'ai'), false);
});
