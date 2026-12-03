import test from 'node:test';
import assert from 'node:assert/strict';
import { workspaceShortcut, savedAppIds } from '../lib/navigation.mjs';
import { products } from '../lib/products.ts';

test('incomplete keyboard events and IME composition never crash or hijack typing', () => {
  for (const event of [null, {}, {key: undefined}, {key: 3}, {key: 'k', ctrlKey:true, isComposing:true}]) assert.equal(workspaceShortcut(event), null);
  assert.equal(workspaceShortcut({key: '/', target:{tagName:'INPUT'}}), null);
  assert.equal(workspaceShortcut({key: '/', target:{tagName:'DIV',isContentEditable:true}}), null);
  assert.equal(workspaceShortcut({key: '/', target:{tagName:'SELECT'}}), null);
  assert.equal(workspaceShortcut({key: '/', target:{tagName:'BODY'}}), 'search');
  assert.equal(workspaceShortcut({key: 'K', metaKey:true, target:{tagName:'INPUT'}}), 'search');
  assert.equal(workspaceShortcut({key: 'Escape'}), 'close');
});
test('browser app preferences reject malformed, unknown and duplicate IDs', () => {
  assert.deepEqual(savedAppIds(['search','deleted-product',4,'search','docs'],['search','docs']),['search','docs']);
  assert.deepEqual(savedAppIds(null,['search']),[]);
  assert.deepEqual(savedAppIds(['search','docs'],['search','docs'],1),['search']);
});
test('deduplicated products keep distinct IDs and current social routes', () => {
  assert.equal(new Set(products.map(product=>product.id)).size,products.length);
  for (const [id,port] of [['bchat',3060],['bicord',3058],['zimzam',3059],['bazcircle',3017],['bazclips',3014]]) {
    assert.equal(Number(new URL(products.find(product=>product.id===id).href).port),port);
  }
  for(const product of products) if(product.status==='available') assert.ok(product.href,`${product.name} requires an actual destination`);
});
