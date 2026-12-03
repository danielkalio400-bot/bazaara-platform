import test from 'node:test';
import assert from 'node:assert/strict';
process.env.DATABASE_URL ??= 'postgresql://localhost/drive_test';
process.env.DRIVE_ROUTER_KIND = 'OSRM'; process.env.DRIVE_ROUTER_URL = 'https://routing.example.test';
process.env.DRIVE_GEOCODER_URL = 'https://geocoder.example.test/search';
const { providerJSON, providerURL } = await import('./provider-http.js');
const { roadRoute, searchAddresses } = await import('./road-routing.js');
const { createRequire } = await import('node:module');
const releaseConfig = createRequire(import.meta.url)('../../../../scripts/configuration/drive-mobile-config.cjs');
const originalFetch = globalThis.fetch;
const pickup = { latitude: 4.8156, longitude: 7.0498 }, dropoff = { latitude: 4.8246, longitude: 7.0069 };
test.afterEach(() => { globalThis.fetch = originalFetch; });
test('provider transport rejects redirects/oversized bodies and never leaks credentials in errors', async () => {
  assert.throws(() => providerURL('http://routing.example.test', true));
  assert.throws(() => providerURL('https://user:secret@routing.example.test', false));
  globalThis.fetch = async (_url, init) => { assert.equal(init?.redirect, 'error'); return new Response('private-provider-token-and-phone', { status: 500 }); };
  await assert.rejects(providerJSON('https://routing.example.test'), error => error instanceof Error && !error.message.includes('private-provider'));
  globalThis.fetch = async () => new Response('x'.repeat(100));
  await assert.rejects(providerJSON('https://routing.example.test', {}, 10));
});
test('road result must connect both chosen endpoints and cannot understate straight-line distance', async () => {
  const result = { code: 'Ok', routes: [{ distance: 6500.2, duration: 1200.1, geometry: { type: 'LineString', coordinates: [[pickup.longitude, pickup.latitude], [dropoff.longitude, dropoff.latitude]] } }] };
  globalThis.fetch = async (url) => { assert.match(String(url), /route\/v1\/driving\/7.0498,4.8156;7.0069,4.8246/); return Response.json(result); };
  const route = await roadRoute(pickup, dropoff); assert.equal(route.distanceMeters, 6500); assert.equal(route.trafficAware, false);
  result.routes[0]!.geometry.coordinates[1] = [0, 0]; await assert.rejects(roadRoute(pickup, dropoff));
  result.routes[0]!.geometry.coordinates[1] = [dropoff.longitude, dropoff.latitude]; result.routes[0]!.distance = 200; await assert.rejects(roadRoute(pickup, dropoff));
});
test('address search validates coordinates and returns only public place fields', async () => {
  globalThis.fetch = async url => { assert.equal(new URL(String(url)).searchParams.get('format'), 'jsonv2'); return Response.json([{ place_id: 1, display_name: 'Test pickup', lat: '4.8156', lon: '7.0498', private: 'hidden' }]); };
  assert.deepEqual(await searchAddresses('Test pickup'), [{ id: '1', label: 'Test pickup', latitude: 4.8156, longitude: 7.0498 }]);
  globalThis.fetch = async () => Response.json([{ place_id: 2, display_name: 'Invalid latitude', lat: '999', lon: '7' }]);
  await assert.rejects(searchAddresses('Invalid place'));
});
test('release builds require real HTTPS origins, actual role project IDs and no public secrets', () => {
  const env = { EAS_BUILD_PROFILE: 'production', EXPO_PUBLIC_API_BASE_URL: 'https://api.example.test', EXPO_PUBLIC_BAZID_BASE_URL: 'https://id.example.test', EXPO_PUBLIC_DRIVE_WEB_BASE_URL: 'https://drive.example.test', EXPO_PUBLIC_PAY_WEB_BASE_URL: 'https://wallet.example.test', BAZAARA_DRIVE_RIDER_EAS_PROJECT_ID: '11111111-2222-3333-4444-555555555555' };
  assert.equal(releaseConfig({}, 'rider', env).extra.eas.projectId, env.BAZAARA_DRIVE_RIDER_EAS_PROJECT_ID);
  assert.throws(() => releaseConfig({}, 'driver', env));
  assert.throws(() => releaseConfig({}, 'rider', { ...env, EXPO_PUBLIC_API_BASE_URL: 'http://localhost:4000' }));
  assert.throws(() => releaseConfig({}, 'rider', { ...env, EXPO_PUBLIC_AUTH_TOKEN: 'private' }));
});
