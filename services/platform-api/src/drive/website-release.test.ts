import assert from 'node:assert/strict';
import { test } from 'node:test';
import { driveWebsiteDestination, driveWebsiteEntries, driveReleaseTargets } from '@bazaara/contracts';
import { canonicalStoreUrl, verifyDriveStoreListing } from './website-release.js';

const rider = driveReleaseTargets['release-rider-android'].identifier;
const driver = driveReleaseTargets['release-driver-android'].identifier;
const play = (id: string) => 'https://play.google.com/store/apps/details?id=' + id;
const release = { version: '2.6.0', releaseDate: '2026-11-01' };
const html = (id: string) => '<head><link rel="canonical" href="' + play(id) + '"><meta property="og:title" content="Drive test listing"></head>';

test('website destinations reject unsafe and production-local links; role pages stay distinct', () => {
  for (const url of ['javascript:alert(1)', 'https://user@drive.example.org', 'https://127.0.0.1', 'https://192.168.0.1', 'https://[::1]', 'http://localhost:3068', 'https://drive.local']) {
    assert.equal(driveWebsiteDestination(url, false), null);
  }
  assert.equal(driveWebsiteDestination('http://10.0.2.2:3068/legal/driver-terms', true), 'http://10.0.2.2:3068/legal/driver-terms');
  for (const [role, expected] of [['RIDER', '/legal/rider-terms'], ['DRIVER', '/legal/driver-terms']] as const) {
    const entries = driveWebsiteEntries(role);
    assert.equal(entries.find(([key]) => key === 'terms')?.[2], expected);
    assert.equal(new Set(entries.map(([key]) => key)).size, entries.length);
  }
});

test('Play publication checks the requested country and expected package without following redirects', async () => {
  assert.throws(() => canonicalStoreUrl('release-driver-android', 'NG', play(rider)));
  assert.throws(() => canonicalStoreUrl('release-rider-android', 'NG', 'https://files.example.org/drive.apk'));
  const input = { ...release, storeUrl: play(rider) };
  const result = await verifyDriveStoreListing('release-rider-android', 'GH', input, async (url, options) => {
    assert.equal(new URL(String(url)).searchParams.get('gl'), 'GH');
    assert.equal(options?.redirect, 'error');
    return new Response(html(rider));
  });
  assert.ok(result.verifiedAt);
  for (const response of [new Response(html(driver)), new Response('', { status: 404 }), new Response('<html>Not available</html>')]) {
    await assert.rejects(verifyDriveStoreListing('release-rider-android', 'GH', input, async () => response), /could not be verified/);
  }
});

test('Apple release requires matching role, App Store ID, version and date in the selected country', async () => {
  const input = { ...release, storeUrl: 'https://apps.apple.com/us/app/drive-test/id123456789' };
  const entry = { bundleId: driver, trackId: 123456789, version: release.version, currentVersionReleaseDate: release.releaseDate + 'T00:00:00Z' };
  const result = await verifyDriveStoreListing('release-driver-ios', 'NG', input, async url => {
    const lookup = new URL(String(url));
    assert.equal(lookup.origin, 'https://itunes.apple.com');
    assert.equal(lookup.searchParams.get('country'), 'ng');
    assert.equal(lookup.searchParams.get('bundleId'), driver);
    return Response.json({ results: [entry] });
  });
  assert.equal(result.storeUrl, 'https://apps.apple.com/ng/app/id123456789');
  for (const change of [{ bundleId: rider }, { trackId: 987654321 }, { version: '2.5.0' }, { currentVersionReleaseDate: '2026-10-01' }]) {
    await assert.rejects(verifyDriveStoreListing('release-driver-ios', 'NG', input, async () => Response.json({ results: [{ ...entry, ...change }] })), /could not be verified/);
  }
});
