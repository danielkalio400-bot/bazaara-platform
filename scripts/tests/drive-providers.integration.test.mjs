import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import formbody from '@fastify/formbody';
import twilio from 'twilio';
const url = process.env.DRIVE_TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.includes('drive_test')) throw Error('Use a disposable DRIVE_TEST_DATABASE_URL containing drive_test');
Object.assign(process.env, { DATABASE_URL: url, NODE_ENV: 'test', REGION: 'DRIVE_PROVIDER_TEST', DRIVE_LIVE_ENABLED: 'true', DRIVE_PIN_ENCRYPTION_KEY: 'isolated-provider-test-key-never-a-live-secret', DRIVE_ROUTER_KIND: 'OSRM', DRIVE_ROUTER_URL: 'https://routing.example.test', DRIVE_GEOCODER_URL: 'https://geocoder.example.test/search', DRIVE_VOICE_PROVIDER: 'TWILIO', DRIVE_VOICE_ACCOUNT_SID: 'AC' + '1'.repeat(32), DRIVE_VOICE_AUTH_TOKEN: '2'.repeat(32), DRIVE_VOICE_CALLER_ID: '+15005550010', DRIVE_VOICE_PUBLIC_BASE_URL: 'https://drive-api.example.test' });
const { db } = await import('@bazaara/db');
const { driveRoutes } = await import('../../services/platform-api/src/drive/routes.ts');
const {TEST_POLICY} = await import('../../services/platform-api/src/drive/test-fixtures/policy.ts');
const { walletAccount, ledgerBalance } = await import('../../services/platform-api/src/drive/finance.ts');
const { postJournal } = await import('@bazaara/ledger');
const { stopTripVoice } = await import('../../services/platform-api/src/drive/voice-routes.ts');
const { assignNearestDriver } = await import('../../services/platform-api/src/drive/service.ts');
const app = Fastify({ logger: false }); await app.register(cookie); await app.register(formbody);
app.addHook('onRequest', async req => {
  if (req.headers['x-drive-test-user']) req.auth = {
    userId: req.headers['x-drive-test-user'], channel: 'NATIVE', sessionId: 'provider-isolated-test',
    verificationLevel: 'IDENTITY_VERIFIED', scopes: [req.headers['x-drive-test-role'] === 'driver' ? 'drive.driver' : 'drive.rider'],
  };
});
app.setErrorHandler((error, req, reply) => reply.code(error.statusCode ?? (error.name === 'ZodError' ? 400 : 500)).send({ error: { message: error.message } }));
await driveRoutes(app); await app.ready();
const pickup = { label: 'Synthetic pickup', latitude: 4.8156, longitude: 7.0498 }, dropoff = { label: 'Synthetic destination', latitude: 4.8246, longitude: 7.0069 };
const originalFetch = globalThis.fetch; let requests = [], mode = 'normal', phoneIndex = 100, callIndex = 0;
const sid = () => 'CA' + (++callIndex).toString(16).padStart(32, '0');
async function callback(id, callSid, status, sequence, tampered = false) {
  const fields = { AccountSid: process.env.DRIVE_VOICE_ACCOUNT_SID, CallSid: callSid, CallStatus: status, SequenceNumber: String(sequence) };
  const signature = twilio.getExpectedTwilioSignature(process.env.DRIVE_VOICE_AUTH_TOKEN, `https://drive-api.example.test/v1/drive/voice/callback/${id}`, fields);
  if (tampered) fields.CallStatus = 'completed';
  return app.inject({ method: 'POST', url: `/v1/drive/voice/callback/${id}`, headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-twilio-signature': signature }, payload: new URLSearchParams(fields).toString() });
}
globalThis.fetch = async (url, init) => {
  const u = new URL(String(url)); requests.push({ url: u, init });
  if (u.hostname === 'routing.example.test') {
    if (mode === 'route-fail') return new Response('provider secret', { status: 500 });
    return Response.json({ code: 'Ok', routes: [{ distance: 6500, duration: 1200, geometry: { type: 'LineString', coordinates: [[pickup.longitude, pickup.latitude], [dropoff.longitude, dropoff.latitude]] } }] });
  }
  if (u.hostname === 'geocoder.example.test') return Response.json([{ place_id: 1, display_name: 'Synthetic pickup address', lat: String(pickup.latitude), lon: String(pickup.longitude) }]);
  if (u.hostname === 'api.twilio.com') {
    if (/\/Calls\.json$/.test(u.pathname)) {
      if (mode === 'voice-timeout') throw Error('uncertain provider request');
      const callSid = sid();
      if (mode === 'callback-race') { const form = new URLSearchParams(String(init.body)); const id = new URL(form.get('StatusCallback')).pathname.split('/').at(-1); assert.equal((await callback(id, callSid, 'in-progress', 2)).statusCode, 204); }
      return Response.json({ sid: callSid, status: 'queued' });
    }
    return Response.json({ sid: u.pathname.split('/').at(-1).replace('.json', ''), status: 'completed' });
  }
  throw Error(`Unexpected test network destination: ${u.hostname}`);
};
async function call(method, path, user, payload, status = 200, key = randomUUID()) {
  if(method==='PATCH'&&payload?.status==='CANCELLED'&&user&&status===200){
    const id=path.split('/')[4],review=await call('GET',`/v1/drive/rides/${id}/cancellation`,user);
    const challenge=await call('POST',`/v1/drive/rides/${id}/cancellation-code`,user,{reasonCode:'OTHER',reason:payload.reason,expectedFeeMinor:review.feeMinor},201);
    const notices=await call('GET','/v1/drive/notifications?role=RIDER',user);
    const code=notices.notifications.find(n=>n.challengeId===challenge.challengeId).body.match(/\b\d{6}\b/)[0];
    payload={status:'CANCELLED',challengeId:challenge.challengeId,cancellationCode:code};
  }
  const response = await app.inject({ method, url: path, payload, headers: {
    ...(user ? { 'x-drive-test-user': user.id, 'x-drive-test-role': user.driver ? 'driver' : 'rider' } : {}),
    'idempotency-key': key,
  } });
  const result = response.json(); assert.equal(response.statusCode, status, JSON.stringify(result)); return result;
}
async function actor(driver = false, verified = true) {
  const user = await db.user.create({ data: { displayName: 'Synthetic provider test' } });
  await db.userPhone.create({ data: { userId: user.id, e164: '+1500555' + String(++phoneIndex).padStart(4, '0'), verifiedAt: verified ? new Date() : null, isPrimary: true } });
  if (driver) await db.driveDriverProfile.create({ data: { userId: user.id, approvalStatus: 'APPROVED', availability: 'BUSY', currentLatitude: pickup.latitude, currentLongitude: pickup.longitude, locationAccuracyMeters: 5, lastLocationAt: new Date() } });
  await db.$transaction(async tx => { const wallet = await walletAccount(tx, `user:${user.id}`, 'NGN', user.id); const clearing = await tx.ledgerAccount.create({ data: { code: `provider-test:${user.id}`, kind: 'TEST_CLEARING', currency: 'NGN' } }); await postJournal(tx, { reference: `provider-test-fund:${user.id}`, kind: 'TEST_FUNDING', currency: 'NGN', lines: [{ accountId: clearing.id, direction: 'DEBIT', amountMinor: 2000000n }, { accountId: wallet.account.id, direction: 'CREDIT', amountMinor: 2000000n }] }); });
  return { ...user, driver };
}
async function book(verified = true) {
  const rider = await actor(false, verified), driver = await actor(true); const quote = await call('POST', '/v1/drive/pricing', rider, { pickup, dropoff, rideClass: 'GO', distanceMeters: 200, durationSeconds: 60 }, 201);
  const result = await call('POST', '/v1/drive/rides', rider, { quoteId: quote.id }, 201);
  await db.driveRide.update({ where: { id: result.ride.id }, data: { status: 'DRIVER_ASSIGNED', driverUserId: driver.id } });
  return { rider, driver, quote, id: result.ride.id };
}
test.before(async () => { await db.drivePolicy.create({ data: { region: process.env.REGION, status: 'APPROVED', effectiveFrom: new Date(), proposedByUserId: 'synthetic-proposer', approvedByUserId: 'synthetic-reviewer', approvedAt: new Date(), config: { ...TEST_POLICY, launchApproved: true, eligibilityAndInsuranceApproved: true, retentionAndResidencyApproved: true, licensingAndTermsApproved: true, penaltyDistributionApproved: true, cancellationExceptionsApproved: true } } }); });
test.beforeEach(() => { requests = []; mode = 'normal'; });
test.after(async () => { globalThis.fetch = originalFetch; await app.close(); await db.$disconnect(); });
test('live road pricing ignores client understatements, persists geometry, and books against frozen fare', async () => {
  const b = await book(); assert.equal(b.quote.distanceMeters, 6500); assert.equal(b.quote.durationSeconds, 1200); assert.equal(b.quote.pilot, false); assert.equal(b.quote.routeSource, 'OSRM');
  const stored = await db.drivePricingQuote.findUniqueOrThrow({ where: { id: b.quote.id } }); assert.equal(stored.pricingSnapshot.route.geometry.coordinates.length, 2);
  const available = await db.$transaction(async tx => ledgerBalance(tx, (await walletAccount(tx, `user:${b.rider.id}`, 'NGN', b.rider.id)).account.id)); assert.equal(available, 2000000n - stored.totalMinor);
});
test('routing failure creates no quote or debit; address search returns validated locations', async () => {
  const user = await actor(); const before = await db.drivePricingQuote.count(); mode = 'route-fail';
  const result = await call('POST', '/v1/drive/pricing', user, { pickup, dropoff, rideClass: 'GO' }, 503); assert.ok(!JSON.stringify(result).includes('secret')); assert.equal(await db.drivePricingQuote.count(), before);
  const places = await call('GET', '/v1/drive/places?q=Synthetic', null); assert.equal(places.places[0].latitude, pickup.latitude);
});
test('private voice requires participant access, consent, verified phones and fresh nearby GPS', async () => {
  const b = await book(); const outsider = await actor();
  await call('POST', `/v1/drive/rides/${b.id}/voice`, outsider, { consent: true }, 404);
  await call('POST', `/v1/drive/rides/${b.id}/voice`, b.rider, { consent: false }, 400);
  await db.driveDriverProfile.update({ where: { userId: b.driver.id }, data: { lastLocationAt: new Date(Date.now() - 31000) } });
  await call('POST', `/v1/drive/rides/${b.id}/voice`, b.rider, { consent: true }, 409);
  const unverified = await book(false); await call('POST', `/v1/drive/rides/${unverified.id}/voice`, unverified.rider, { consent: true }, 409);
  assert.equal(requests.filter(r => r.url.hostname === 'api.twilio.com').length, 0);
});
test('call replay dials once, masks both legs, keeps phones out of API and stored command', async () => {
  const b = await book(); const key = randomUUID(); const first = await call('POST', `/v1/drive/rides/${b.id}/voice`, b.rider, { consent: true }, 202, key);
  const replay = await call('POST', `/v1/drive/rides/${b.id}/voice`, b.rider, { consent: true }, 200, key); assert.equal(first.call.id, replay.call.id);
  await call('POST', `/v1/drive/rides/${b.id}/voice`, b.driver, { consent: true }, 409);
  const outbound = requests.filter(r => /\/Calls\.json$/.test(r.url.pathname)); assert.equal(outbound.length, 1);
  const form = new URLSearchParams(outbound[0].init.body); assert.equal(form.get('From'), process.env.DRIVE_VOICE_CALLER_ID); assert.match(form.get('Twiml'), /callerId="\+15005550010"/); assert.equal(form.get('Record'), 'false'); assert.match(form.get('Twiml'), /do-not-record/);
  const info = await call('GET', `/v1/drive/rides/${b.id}/communication`, b.rider); const stored = await db.driveVoiceCall.findUniqueOrThrow({ where: { id: first.call.id } }); assert.ok(!JSON.stringify([info, stored]).includes('+1500'));
  await call('POST', `/v1/drive/rides/${b.id}/voice/end`, b.driver, {}); assert.equal((await db.driveVoiceCall.findUniqueOrThrow({ where: { id: first.call.id } })).status, 'completed');
});
test('uncertain create is never redialled, and signed callback recovers then rejects tampering/reordering', async () => {
  const b = await book(); const key = randomUUID(); mode = 'voice-timeout';
  const first = await call('POST', `/v1/drive/rides/${b.id}/voice`, b.rider, { consent: true }, 202, key); assert.equal(first.call.status, 'UNKNOWN');
  await call('POST', `/v1/drive/rides/${b.id}/voice`, b.rider, { consent: true }, 200, key); assert.equal(requests.filter(r => /\/Calls\.json$/.test(r.url.pathname)).length, 1);
  const callSid = sid(); assert.equal((await callback(first.call.id, callSid, 'ringing', 1, true)).statusCode, 403);
  assert.equal((await callback(first.call.id, callSid, 'in-progress', 2)).statusCode, 204);
  await callback(first.call.id, callSid, 'ringing', 1); assert.equal((await db.driveVoiceCall.findUniqueOrThrow({ where: { id: first.call.id } })).status, 'in-progress');
  await callback(first.call.id, callSid, 'completed', 3); await callback(first.call.id, callSid, 'in-progress', 4); assert.equal((await db.driveVoiceCall.findUniqueOrThrow({ where: { id: first.call.id } })).status, 'completed');
});
test('early callback cannot be regressed by create response; terminal trips request provider hangup', async () => {
  const b = await book(); mode = 'callback-race'; const result = await call('POST', `/v1/drive/rides/${b.id}/voice`, b.rider, { consent: true }, 202); assert.equal(result.call.status, 'in-progress');
  await call('PATCH', `/v1/drive/rides/${b.id}/status`, b.rider, { status: 'CANCELLED', reason: 'Synthetic cancellation' });
  assert.equal((await db.driveVoiceCall.findUniqueOrThrow({ where: { id: result.call.id } })).status, 'completed');
  await stopTripVoice(b.id); assert.equal(requests.filter(r => /\/Calls\/CA/.test(r.url.pathname)).length, 1);
});
test('live GPS rejects stale timestamps and mocked device fixes', async () => {
  const b = await book();
  await call('POST', '/v1/drive/driver/location', b.driver, { ...pickup, recordedAt: new Date(Date.now() - 31000).toISOString() }, 409);
  await call('POST', '/v1/drive/driver/location', b.driver, { latitude: pickup.latitude, longitude: pickup.longitude, recordedAt: new Date().toISOString(), mocked: true }, 409);
  await call('POST', '/v1/drive/driver/location', b.driver, { latitude: pickup.latitude, longitude: pickup.longitude, accuracyMeters: 5, recordedAt: new Date().toISOString(), mocked: false });
});
test('offline is available without GPS permission and refuses an unresolved active trip', async () => {
  const user = await actor(true);
  const offline = await call('POST', '/v1/drive/driver/offline', user, {});
  assert.equal(offline.profile.availability, 'OFFLINE');
  const b = await book(); await call('POST', '/v1/drive/driver/offline', b.driver, {}, 409);
});
test('the legacy driver profile route cannot edit an approved vehicle', async () => {
  const user = await actor(true); const profile = await db.driveDriverProfile.findUniqueOrThrow({ where: { userId: user.id } });
  const vehicle = { rideClass: 'GO', make: 'Toyota', model: 'Corolla', color: 'Blue', plateNumber: 'SYN-' + phoneIndex, capacity: 4 };
  await db.driveVehicle.create({ data: { ...vehicle, driverProfileId: profile.id, status: 'APPROVED', active: true } });
  await call('POST', '/v1/drive/driver/profile', user, { vehicle: { ...vehicle, color: 'Red' } }, 409);
  const stored = await db.driveVehicle.findUniqueOrThrow({ where: { plateNumber: vehicle.plateNumber } });
  assert.equal(stored.status, 'APPROVED');
  assert.equal(stored.active, true);
  assert.equal(stored.color, 'Blue');
});
test('repeated fresh telemetry does not send a second dispatch offer while the first is open', async () => {
  const b = await book(); const user = await actor(true); const profile = await db.driveDriverProfile.findUniqueOrThrow({ where: { userId: user.id } });
  await db.driveDriverProfile.update({ where: { id: profile.id }, data: { availability: 'ONLINE', serviceClasses: ['GO'] } });
  await db.driveVehicle.create({ data: { driverProfileId: profile.id, rideClass: 'GO', make: 'Toyota', model: 'Corolla', color: 'Blue', plateNumber: 'DIS-' + phoneIndex, status: 'APPROVED', active: true } });
  for (const type of ['DRIVER_LICENCE', 'VEHICLE_INSURANCE', 'VEHICLE_INSPECTION']) await db.driveDriverDocument.create({ data: { driverProfileId: profile.id, type, status: 'APPROVED', expiresAt: new Date(Date.now() + 86400000) } });
  await db.driveRide.update({ where: { id: b.id }, data: { status: 'MATCHING', driverUserId: null } });
  await assignNearestDriver(b.id); await assignNearestDriver(b.id);
  assert.equal(await db.driveDispatchOffer.count({ where: { rideId: b.id, status: 'OFFERED' } }), 1);
  await db.driveDriverDocument.updateMany({ where: { driverProfileId: profile.id, type: 'DRIVER_LICENCE' }, data: { expiresAt: new Date(Date.now() - 1000) } });
  const offer = await db.driveDispatchOffer.findFirstOrThrow({ where: { rideId: b.id, status: 'OFFERED' } });
  await call('POST', `/v1/drive/driver/offers/${offer.id}/accept`, user, {}, 409);
});
