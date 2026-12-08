import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  driveNavigationKeys,
  parseGlassNavigation,
} from '../../packages/contracts/src/drive-glass-navigation.ts';

const menuFor = role => ({
  bounds: { left: 0, top: 720, width: 390, height: 64 },
  items: driveNavigationKeys(role).map(key => ({ key, label: key === 'account' ? 'Àkọọ́lẹ̀' : key })),
  selected: 'home',
});

test('Rider and Driver keep separate tab lists with localized labels', () => {
  for (const role of ['RIDER', 'DRIVER']) {
    const menu = menuFor(role);
    assert.deepEqual(parseGlassNavigation(menu, role), menu);
    assert.deepEqual(parseGlassNavigation({ ...menu, selected: null }, role)?.selected, null);
  }
  assert.equal(parseGlassNavigation(menuFor('RIDER'), 'DRIVER'), null);
  assert.equal(parseGlassNavigation(menuFor('DRIVER'), 'RIDER'), null);
});

test('unmounted, malformed or oversized overlays leave navigation in the web view', () => {
  const valid = menuFor('RIDER');
  for (const bad of [
    null,
    { ...valid, bounds: { ...valid.bounds, top: -1 } },
    { ...valid, bounds: { ...valid.bounds, width: Infinity } },
    { ...valid, bounds: { ...valid.bounds, height: 220 } },
    { ...valid, items: valid.items.slice(1) },
    { ...valid, items: [null, ...valid.items.slice(1)] },
    { ...valid, items: [{ key: 'home', label: 'H'.repeat(65) }, ...valid.items.slice(1)] },
    { ...valid, selected: 'earnings' },
  ]) {
    assert.equal(parseGlassNavigation(bad, 'RIDER'), null);
  }
});
