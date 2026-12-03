import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PlaceIndex, stableId } from '../src/place-index.mjs';
import { encodePin, decodePin } from '../src/pins.mjs';
const fixture = (overrides = {}) => ({ source: 'licensed-test-only', sourceId: 'record-1', license: 'test-fixture', attribution: 'Isolated test fixture, not production geography', name: 'Library West', aliases: ['Bibliothèque'], category: 'library', address: 'Test Avenue', lat: 4.81, lon: 7.03, ...overrides });

test('canonical aliases, atomic imports, version restoration and durable saved references', t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'bmap-index-')); t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const file = path.join(directory, 'places.sqlite'); let index = new PlaceIndex(file);
  const [first] = index.import([fixture()]); assert.equal(first.id, stableId('licensed-test-only', 'record-1')); assert.equal(first.version, 1);
  assert.throws(() => index.import([fixture({ sourceId: 'new-allowed' }), fixture({ sourceId: 'invalid', lat: 200 })]), /valid range/); assert.equal(index.count(), 1);
  index.save('account-a', first.id, 'Reading'); assert.deepEqual(index.saved('account-b'), []);
  const [second] = index.import([fixture({ id: 'plc_changed_candidate_id', name: 'Renamed Library' })]); assert.equal(second.id, first.id); assert.equal(second.version, 2);
  const [third] = index.import([fixture({ id: first.id, sourceId: 'replacement-source-id', name: 'Canonical Library', lon: 7.04 })]); assert.equal(third.id, first.id); assert.equal(third.sourceAliases.length, 2);
  assert.equal(index.saved('account-a')[0].place.name, 'Canonical Library');
  const restored = index.restore(first.id, 1, 'reviewed-rollback'); assert.equal(restored.name, 'Library West'); assert.equal(restored.version, 4); assert.equal(index.versions(first.id)[0].actor, 'reviewed-rollback');
  index.close(); index = new PlaceIndex(file); assert.equal(index.get(first.id).name, 'Library West'); assert.equal(index.saved('account-a')[0].label, 'Reading'); index.close();
});

test('search supports prefix/diacritics, viewport dateline, nearby distance and closed suppression', t => {
  const index = new PlaceIndex(':memory:'); t.after(() => index.close());
  index.import([fixture(), fixture({ sourceId: 'east', aliases: [], name: 'Eastern Library', lat: 0, lon: 179.9 }), fixture({ sourceId: 'west', aliases: [], name: 'Western Library', lat: 0, lon: -179.9 }), fixture({ sourceId: 'closed', name: 'Closed Library', status: 'closed' })]);
  assert.equal(index.search({ q: 'bibliotheque' }).places.length, 1);
  assert.equal(index.search({ q: 'Lib', prefix: true }).places.length, 3);
  assert.equal(index.search({ bbox: [170,-1,-170,1] }).places.length, 2);
  const nearby = index.search({ lat: 4.81, lon: 7.03, radius: 1000 }); assert.equal(nearby.places.length, 1); assert.equal(nearby.places[0].distanceMeters, 0);
  assert.throws(() => index.search({ lat: 0 }), /together/); assert.throws(() => index.search({ radius: 500000, lat: 0, lon: 0 }), /radius/);
  assert.throws(() => index.import([fixture({ sourceId: 'private', private: true })]), /public/);
});

test('contributions do not publish facts or verify claims and remain account scoped', t => {
  const index = new PlaceIndex(':memory:'); t.after(() => index.close()); const [place] = index.import([fixture()]);
  const claim = index.contribute('account-a', { type: 'claim', placeId: place.id, detail: 'Ownership evidence submitted for review.' });
  assert.equal(index.get(place.id).version, 1); assert.equal(index.contributions('account-b').length, 0);
  const review = index.review(claim.id, { decision: 'accepted', reviewer: 'operator' }); assert.equal(review.published, false); assert.equal(index.get(place.id).version, 1);
  assert.throws(() => index.review(claim.id, { decision: 'accepted', reviewer: 'operator' }), /Pending contribution/);
});

test('BM1 preserves WGS84 coordinates within a microdegree and detects transcription changes', () => {
  for (const [lat,lon] of [[-90,-180],[90,180],[4.81234567,7.03456789],[0,0]]) {
    const pin = encodePin(lat,lon); const decoded = decodePin(pin); assert.ok(Math.abs(decoded.lat-lat) <= 0.00000051); assert.ok(Math.abs(decoded.lon-lon) <= 0.00000051); assert.equal(decoded.postalAddress, false);
    assert.throws(() => decodePin(pin.slice(0,-1)+(pin.endsWith('0')?'1':'0')), /checksum/);
  }
});

test('orphaned SQLite recovery files are preserved and fail closed', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'bmap-orphan-')); const file = path.join(directory,'missing.sqlite'); fs.writeFileSync(file+'-wal','original-journal');
  try { assert.throws(() => new PlaceIndex(file), /orphaned SQLite/); assert.equal(fs.readFileSync(file+'-wal','utf8'),'original-journal'); assert.equal(fs.existsSync(file), false); } finally { fs.rmSync(directory,{ recursive:true,force:true }); }
});
