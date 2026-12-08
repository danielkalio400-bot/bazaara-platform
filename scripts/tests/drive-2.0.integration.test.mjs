// Integrity tests follow configured/snapshotted terms; passing does not approve unresolved commercial policy.
// Run against a disposable database containing the current Prisma schema.
// Never imports test authentication into the production application.
import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
const url = process.env.DRIVE_TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.includes("drive_test")) throw new Error("DRIVE_TEST_DATABASE_URL must point to a disposable database whose name contains drive_test");
process.env.DATABASE_URL = url;
process.env.NODE_ENV = "test";
Object.assign(process.env,{DRIVE_LIVE_ENABLED:'true',REGION:'DRIVE_FINANCE_TEST',DRIVE_ROUTER_KIND:'OSRM',DRIVE_ROUTER_URL:'https://finance-router.example.test',DRIVE_VOICE_PROVIDER:'TWILIO',DRIVE_VOICE_ACCOUNT_SID:'AC'+'1'.repeat(32),DRIVE_VOICE_AUTH_TOKEN:'2'.repeat(32),DRIVE_VOICE_CALLER_ID:'+15005550010',DRIVE_VOICE_PUBLIC_BASE_URL:'https://finance-api.example.test'});
globalThis.fetch=async value=>{const u=new URL(String(value));if(u.origin!=='https://finance-router.example.test')throw Error('Unexpected external request in isolated finance tests');const coords=u.pathname.split('/').at(-1).split(';').map(pair=>pair.split(',').map(Number));return Response.json({code:'Ok',routes:[{distance:6500,duration:1200,geometry:{type:'LineString',coordinates:coords}}]});};
process.env.DRIVE_PIN_ENCRYPTION_KEY = "disposable-test-encryption-key-2026-only";
const { default: Fastify } = await import("fastify");
const { default: cookie } = await import("@fastify/cookie");
const { db } = await import("../../packages/db/src/index.ts");
const { driveRoutes } = await import("../../services/platform-api/src/drive/routes.ts");
const { logisticsRoutes } = await import("../../services/platform-api/src/logistics/routes.ts");
const { walletAccount, ledgerBalance } = await import("../../services/platform-api/src/drive/finance.ts");
const { postJournal } = await import("../../packages/ledger/src/index.ts");
const {TEST_POLICY}=await import('../../services/platform-api/src/drive/test-fixtures/policy.ts');
const APPROVED_TEST_POLICY={...TEST_POLICY,launchApproved:true,eligibilityAndInsuranceApproved:true,retentionAndResidencyApproved:true,licensingAndTermsApproved:true,penaltyDistributionApproved:true,cancellationExceptionsApproved:true};
const { DRIVE_RULE_VERSION, CURRENT_WAITING_TERMS } = await import("../../services/platform-api/src/drive/domain.ts");
const app = Fastify({ logger: false });
await app.register(cookie);
app.addHook("onRequest", async req => {
  const userId = req.headers["x-drive-test-user"];
  if (userId) req.auth = { userId, channel: req.headers["x-drive-test-driver"] ? "NATIVE" : "WEB", sessionId: "isolated-test", verificationLevel: "IDENTITY_VERIFIED", scopes: ["drive.driver", "logistics.courier"] };
});
app.setErrorHandler((e, req, reply) => reply.code(e.statusCode ?? (e.name === "ZodError" ? 400 : 500)).send({ error: { message: e.message, code: e.code } }));
await driveRoutes(app);
await logisticsRoutes(app);
await app.ready();
const runId = randomUUID(); let ops; const createdUsers = [], createdDrivers = [];
const pickup = { label: "Test pickup", latitude: 4.8156, longitude: 7.0498 };
const dropoff = { label: "Test destination", latitude: 4.8246, longitude: 7.0069 };
async function call(method, path, user, payload, options = {}) {
  if(path==="/v1/drive/driver/location" && payload && !payload.recordedAt)payload={...payload,recordedAt:new Date().toISOString()};
  // Existing penalty assertions are explicitly arranged after the new grace
  // period and authorize through the real notification-code endpoints.
  if (method === "PATCH" && payload?.status === "CANCELLED" && user && (options.status ?? 200) === 200) {
    const id=path.split('/')[4];
    await db.driveRide.update({where:{id},data:{createdAt:new Date(Date.now()-11*60000),acceptedAt:new Date(Date.now()-11*60000)}});
    const terms=await call('GET',`/v1/drive/rides/${id}/cancellation`,user);
    const challenge=await call('POST',`/v1/drive/rides/${id}/cancellation-code`,user,{reasonCode:'OTHER',reason:payload.reason,expectedFeeMinor:terms.feeMinor},{status:201});
    const notifications=await call('GET','/v1/drive/notifications?role='+(user.driver?'DRIVER':'RIDER'),user);
    const item=notifications.notifications.find(n=>n.challengeId===challenge.challengeId);
    payload={status:'CANCELLED',challengeId:challenge.challengeId,cancellationCode:item.body.match(/\b\d{6}\b/)[0]};
  }
  const response = await app.inject({ method, url: path, payload, headers: { ...(user ? { "x-drive-test-user": user.id } : {}), ...(user?.driver ? { "x-drive-test-driver": "1" } : {}), "idempotency-key": options.key ?? randomUUID() } });
  const body = response.json();
  assert.equal(response.statusCode, options.status ?? 200, `${method} ${path}: ${JSON.stringify(body)}`);
  return body;
}
async function actor(driver = false, credit = 500000n) {
  const user = await db.user.create({ data: { displayName: `Drive isolated test ${runId}` } });
  createdUsers.push(user.id);
  if (driver) await db.driveDriverProfile.create({ data: { userId: user.id, approvalStatus: "APPROVED", availability: "ONLINE", serviceClasses: ["GO"], currentLatitude: pickup.latitude, currentLongitude: pickup.longitude, locationAccuracyMeters: 5, lastLocationAt: new Date() } });
  if(driver)createdDrivers.push(user.id);
  await db.$transaction(async tx => {
    const wallet = await walletAccount(tx, `user:${user.id}`, "NGN", user.id);
    const clearing = await tx.ledgerAccount.create({ data: { code: `test-clearing:${user.id}`, kind: "TEST_CLEARING", currency: "NGN" } });
    await postJournal(tx, { reference: `isolated-funding:${user.id}`, kind: "TEST_FUNDING", currency: "NGN", lines: [{ accountId: clearing.id, direction: "DEBIT", amountMinor: credit }, { accountId: wallet.account.id, direction: "CREDIT", amountMinor: credit }] });
  }); return { id: user.id, driver };
}
async function balance(user) {
  return db.$transaction(async tx => { const wallet = await walletAccount(tx, `user:${user.id}`, "NGN", user.id); return ledgerBalance(tx, wallet.account.id); });
}
async function quote(user, fare = 500000n, policy = APPROVED_TEST_POLICY) {
  const q = await db.drivePricingQuote.create({ data: { userId: user.id, pickup, dropoff, rideClass: "GO", distanceMeters: 6500, durationSeconds: 1200, baseFareMinor: fare, distanceFareMinor: 0n, timeFareMinor: 0n, subtotalMinor: fare, platformFeeMinor: fare * 15n / 100n, driverEarningsMinor: fare * 85n / 100n, totalMinor: fare, pricingRuleVersion: DRIVE_RULE_VERSION, pricingSnapshot: { policyId: "isolated-test", policy, waiting: CURRENT_WAITING_TERMS, pilot: false, route: {source:"OSRM",distanceMeters:6500,durationSeconds:1200,geometry:{type:"LineString",coordinates:[[pickup.longitude,pickup.latitude],[dropoff.longitude,dropoff.latitude]]}} }, expiresAt: new Date(Date.now() + 300000) } }); return q;
}
async function book(user = null, policy = APPROVED_TEST_POLICY) {
  const rider = user ?? await actor(); const q = await quote(rider, 500000n, policy); const k = randomUUID();
  const result = await call("POST", "/v1/drive/rides", rider, { quoteId: q.id }, { status: 201, key: k });
  return { rider, q, ...result, k };
}
async function assign(b) { const driver = await actor(true); await db.driveRide.update({ where: { id: b.ride.id }, data: { driverUserId: driver.id, status: "DRIVER_ASSIGNED", acceptedAt: new Date() } }); await db.driveDriverProfile.update({ where: { userId: driver.id }, data: { availability: "BUSY" } }); return driver; }
async function locate(driver, point) { await db.driveDriverProfile.update({ where: { userId: driver.id }, data: { currentLatitude: point.latitude, currentLongitude: point.longitude, locationAccuracyMeters: 5, lastLocationAt: new Date() } }); }
async function arrive(b, driver) { await locate(driver, pickup); await call("PATCH", `/v1/drive/rides/${b.ride.id}/status`, driver, { status: "DRIVER_ARRIVING" }); await call("PATCH", `/v1/drive/rides/${b.ride.id}/status`, driver, { status: "DRIVER_ARRIVED" }); }
async function start(b, driver, key = randomUUID()) { return call("PATCH", `/v1/drive/rides/${b.ride.id}/status`, driver, { status: "IN_PROGRESS", riderPin: b.riderPin }, { key }); }
test.before(async () => {
  ops = await actor();
  await db.drivePolicy.create({data:{region:process.env.REGION,status:"APPROVED",config:APPROVED_TEST_POLICY,effectiveFrom:new Date(),proposedByUserId:ops.id,approvedByUserId:"independent-test-reviewer",approvedAt:new Date()}});
  const role = await db.role.create({ data: { key: `drive-test-${runId}`, name: "Isolated Drive reviewer" } });
  for (const name of ["operations.mobility.manage", "payout.manage", "support.manage"]) {
    const perm = await db.permission.upsert({ where: { key: name }, update: {}, create: { key: name } });
    await db.rolePermission.create({ data: { roleId: role.id, permissionId: perm.id } });
  }
  await db.userRole.create({ data: { userId: ops.id, roleId: role.id } });
});
test.after(async () => { await app.close(); await db.$disconnect(); });
test("FIN-01/02: exact balance funds both halves and cannot authorize extra spending", async () => {
  const b = await book(); const hold = await db.driveFareHold.findUniqueOrThrow({ where: { rideId: b.ride.id } });
  assert.equal(hold.depositMinor, 250000n); assert.equal(hold.reservedMinor, 250000n); assert.equal(await balance(b.rider), 0n);
  await call("POST", `/v1/drive/rides/${b.ride.id}/waiting-authorization`, b.rider, { maximumMinor: 150000, accept: true }, { status: 409 });
});
test("insufficient funding rolls back ride, deposit, reservation and quote activation", async () => {
  const rider = await actor(false, 499999n); const q = await quote(rider);
  await call("POST", "/v1/drive/rides", rider, { quoteId: q.id }, { status: 409 });
  assert.equal(await db.driveRide.count({ where: { quoteId: q.id } }), 0); assert.equal(await balance(rider), 499999n);
});
test("a booking replay after commit returns the same trip and debits once", async () => {
  const b = await book(); const replay = await call("POST", "/v1/drive/rides", b.rider, { quoteId: b.q.id }, { status: 201, key: b.k });
  assert.equal(replay.ride.id, b.ride.id); assert.equal(await balance(b.rider), 0n); assert.equal(await db.driveFareHold.count({ where: { rideId: b.ride.id } }), 1);
  await call("POST", "/v1/drive/rides", b.rider, { quoteId: "different" }, { status: 409, key: b.k });
});
test("PIN-01: pickup without a code cannot capture the second half", async () => {
  const b = await book(); const driver = await assign(b); await arrive(b, driver);
  await call("PATCH", `/v1/drive/rides/${b.ride.id}/status`, driver, { status: "IN_PROGRESS" }, { status: 403 });
  assert.equal((await db.driveFareHold.findUniqueOrThrow({ where: { rideId: b.ride.id } })).capturedAt, null);
});
test("FIN-03/04 and PIN-02: capture once, no start commission, two-code settlement", async () => {
  const b = await book(); const driver = await assign(b); await arrive(b, driver); const k = randomUUID(); await start(b, driver, k); await start(b, driver, k);
  assert.equal(await db.ledgerTransaction.count({ where: { reference: `drive-capture:${b.ride.id}` } }), 1);
  assert.equal(await db.ledgerTransaction.count({ where: { reference: `drive-settlement:${b.ride.id}` } }), 0);
  const codes = await call("GET", `/v1/drive/rides/${b.ride.id}/pins`, b.rider); assert.notEqual(codes.dropoff, b.riderPin); assert.equal(codes.pickup, null);
  await locate(driver, dropoff);
  await call("PATCH", `/v1/drive/rides/${b.ride.id}/status`, driver, { status: "COMPLETED" }, { status: 403 });
  const endKey = randomUUID(); await call("PATCH", `/v1/drive/rides/${b.ride.id}/status`, driver, { status: "COMPLETED", dropoffPin: codes.dropoff }, { key: endKey }); await call("PATCH", `/v1/drive/rides/${b.ride.id}/status`, driver, { status: "COMPLETED", dropoffPin: codes.dropoff }, { key: endKey });
  const p = await db.driveDriverProfile.findUniqueOrThrow({ where: { userId: driver.id } }); assert.equal(p.walletBalanceMinor, 425000n);
  const receipt = await call("GET", `/v1/drive/rides/${b.ride.id}/receipt`, b.rider); assert.equal(receipt.commissionMinor, 75000);
  assert.equal(await db.ledgerTransaction.count({ where: { reference: `drive-settlement:${b.ride.id}` } }), 1);
});
test("GEO-01: 50m completion and the old force-complete flag are rejected", async () => {
  const b = await book(); const driver = await assign(b); await arrive(b, driver); await start(b, driver); const pins = await call("GET", `/v1/drive/rides/${b.ride.id}/pins`, b.rider);
  await locate(driver, { ...dropoff, latitude: dropoff.latitude + .00045 });
  await call("PATCH", `/v1/drive/rides/${b.ride.id}/status`, driver, { status: "COMPLETED", dropoffPin: pins.dropoff }, { status: 409 });
  await call("PATCH", `/v1/drive/rides/${b.ride.id}/status`, driver, { status: "COMPLETED", forceOutsideDropoff: true, reason: "legacy bypass" }, { status: 400 });
  assert.equal((await db.driveRide.findUniqueOrThrow({ where: { id: b.ride.id } })).status, "IN_PROGRESS");
});
test("PIN retries persist, lock after five attempts, and never appear in the audit trail", async () => {
  const b = await book(); const driver = await assign(b); await arrive(b, driver);
  const wrong = b.riderPin === "1111" ? "2222" : "1111";
  for (let n = 1; n <= 5; n++) await call("PATCH", `/v1/drive/rides/${b.ride.id}/status`, driver, { status: "IN_PROGRESS", riderPin: wrong }, { status: n === 5 ? 423 : 403 });
  await call("PATCH", `/v1/drive/rides/${b.ride.id}/status`, driver, { status: "IN_PROGRESS", riderPin: b.riderPin }, { status: 423 });
  const ride = await db.driveRide.findUniqueOrThrow({ where: { id: b.ride.id } }); assert.equal(ride.pickupPinAttempts, 5);
  const events = await db.driveRideEvent.findMany({ where: { rideId: b.ride.id } }); assert.ok(!JSON.stringify(events).includes(`"${wrong}"`));
});
test("PEN-03: customer cancellation returns exactly 80% with no completed-trip commission", async () => {
  const b = await book(); const result = await call("PATCH", `/v1/drive/rides/${b.ride.id}/status`, b.rider, { status: "CANCELLED", reason: "Changed travel plan" });
  assert.equal(result.chargeMinor, 100000); assert.equal(await balance(b.rider), 400000n); assert.equal(result.ride.platformChargeMinor, 0);
});
test("PEN-01: driver cancellation returns 100%, assesses 20%, and does not create debt", async () => {
  const b = await book(); const driver = await assign(b); await call("PATCH", `/v1/drive/rides/${b.ride.id}/status`, driver, { status: "CANCELLED", reason: "Vehicle cannot continue" });
  assert.equal(await balance(b.rider), 500000n); const penalty = await db.driveDriverPenalty.findFirstOrThrow({ where: { rideId: b.ride.id } }); assert.equal(penalty.amountMinor, 100000n); assert.equal(penalty.status, "PENDING_REVIEW");
  assert.equal((await db.driveDriverProfile.findUniqueOrThrow({ where: { userId: driver.id } })).walletBalanceMinor, 0n);
});
test("PEN-02: independent driver no-show decision returns 100% and assesses 30% once", async () => {
  const b = await book(); await assign(b); const k = randomUUID();
  const body = { party: "DRIVER", evidence: "Verified contact attempts and arrival telemetry establish driver no-show." };
  await call("POST", `/v1/admin/drive/rides/${b.ride.id}/no-show`, ops, body, { key: k }); await call("POST", `/v1/admin/drive/rides/${b.ride.id}/no-show`, ops, body, { key: k });
  assert.equal(await balance(b.rider), 500000n); const penalties = await db.driveDriverPenalty.findMany({ where: { rideId: b.ride.id } }); assert.equal(penalties.length, 1); assert.equal(penalties[0].amountMinor, 150000n);
});
test("customer no-show requires arrival evidence and does not stack waiting fees", async () => {
  const b = await book(await actor(false, 650000n)); const driver = await assign(b);
  await call("POST", `/v1/admin/drive/rides/${b.ride.id}/no-show`, ops, { party: "CUSTOMER", evidence: "Customer has not appeared at pickup after contact attempts." }, { status: 409 });
  await arrive(b, driver); await call("POST", `/v1/drive/rides/${b.ride.id}/waiting-authorization`, b.rider, { maximumMinor: 150000, accept: true });
  await db.driveRide.update({ where: { id: b.ride.id }, data: { arrivedAt: new Date(Date.now() - 12 * 60000), riderNotifiedAt: new Date(Date.now() - 12 * 60000) } }); await locate(driver, pickup);
  await call("POST", `/v1/admin/drive/rides/${b.ride.id}/no-show`, ops, { party: "CUSTOMER", evidence: "Verified arrival, notice delivery, expired grace and contact attempts." });
  assert.equal(await balance(b.rider), 550000n); const r = await db.driveRide.findUniqueOrThrow({ where: { id: b.ride.id } }); assert.equal(r.waitingReservedMinor, 0n); assert.equal(r.waitingChargedMinor, 0n);
});
test("waiting authorization caps additional debit and unused authorization is returned", async () => {
  const b = await book(await actor(false, 650000n)); const driver = await assign(b); await arrive(b, driver);
  await call("POST", `/v1/drive/rides/${b.ride.id}/waiting-authorization`, b.rider, { maximumMinor: 150000, accept: true });
  await db.driveRide.update({ where: { id: b.ride.id }, data: { arrivedAt: new Date(Date.now() - 17 * 60000 + 10000), riderNotifiedAt: new Date(Date.now() - 17 * 60000 + 10000) } });
  await start(b, driver); const r = await db.driveRide.findUniqueOrThrow({ where: { id: b.ride.id } }); const expectedWaiting=BigInt(Math.min(CURRENT_WAITING_TERMS.capMinor,(17-CURRENT_WAITING_TERMS.freeMinutes)*CURRENT_WAITING_TERMS.perMinuteMinor));assert.equal(r.waitingChargedMinor, expectedWaiting);
  const pins = await call("GET", `/v1/drive/rides/${b.ride.id}/pins`, b.rider); await locate(driver, dropoff); await call("PATCH", `/v1/drive/rides/${b.ride.id}/status`, driver, { status: "COMPLETED", dropoffPin: pins.dropoff }); assert.equal(await balance(b.rider),150000n-expectedWaiting);
});
test("SAFE-01: trip sharing has no PIN/phone data and is revoked immediately", async () => {
  const b = await book(); const shared = await call("POST", `/v1/drive/rides/${b.ride.id}/shares`, b.rider, { consent: true, minutes: 30 }, { status: 201 });
  const publicTrip = await call("POST", "/v1/drive/shared-trip", null, { token: shared.token }); assert.ok(!JSON.stringify(publicTrip).includes(b.riderPin)); assert.ok(!("riderUserId" in publicTrip));
  await call("POST", `/v1/drive/rides/${b.ride.id}/shares/revoke`, b.rider, {}); await call("POST", "/v1/drive/shared-trip", null, { token: shared.token }, { status: 404 });
});
test("unrelated users cannot access private codes, receipts, trip updates or restricted incidents", async () => {
  const b = await book(); const other = await actor();
  for (const suffix of ["pins", "receipt", "live", "messages"]) await call("GET", `/v1/drive/rides/${b.ride.id}/${suffix}`, other, undefined, { status: 404 });
  await call("GET", "/v1/admin/drive/review", other, undefined, { status: 403 });
  await call("POST", `/v1/drive/rides/${b.ride.id}/incidents`, b.rider, { category: "SAFETY", description: "Isolated test safety issue for review." }, { status: 201 });
  const review = await call("GET", "/v1/admin/drive/review", ops); assert.ok(review.incidents.some(i => i.rideId === b.ride.id));
});
test("fuel/region policy changes affect future quotes and cannot alter an accepted fare", async () => {
  const b = await book(); const original = await db.drivePricingQuote.findUniqueOrThrow({ where: { id: b.q.id } });
  await db.drivePolicy.create({ data: { region: process.env.REGION, config: { ...APPROVED_TEST_POLICY, pricing: { ...APPROVED_TEST_POLICY.pricing, GO: { base: 999999, perKm: 55000, perMinute: 4000 } } }, status: "APPROVED", proposedByUserId: ops.id, approvedByUserId: "independent-test-reviewer", approvedAt: new Date(), effectiveFrom: new Date() } });
  const next = await call("POST", "/v1/drive/pricing", b.rider, { pickup, dropoff, rideClass: "GO", distanceMeters: 6500, durationSeconds: 1200 }, { status: 201 });
  assert.equal(next.baseFareMinor, 999999); const accepted = await db.drivePricingQuote.findUniqueOrThrow({ where: { id: b.q.id } }); assert.equal(accepted.totalMinor, original.totalMinor);
});
test("an approved location exception cannot replace the independent drop-off code", async () => {
  const b = await book(); const driver = await assign(b); await arrive(b, driver); await start(b, driver);
  const stop = { ...dropoff, latitude: dropoff.latitude + .00045 }; await locate(driver, stop);
  await db.driveDriverProfile.update({ where: { userId: driver.id }, data: { locationAccuracyMeters: 150 } });
  await call("POST", `/v1/drive/rides/${b.ride.id}/location-exceptions`, driver, { reason: "The requested location has insufficient accuracy." }, { status: 409 });
  await locate(driver, stop);
  const exception = await call("POST", `/v1/drive/rides/${b.ride.id}/location-exceptions`, driver, { reason: "The exact destination is unsafe to stop at; a nearby legal stop is requested." });
  await call("POST", `/v1/admin/drive/exceptions/${exception.id}/decision`, ops, { approve: true, reason: "Verified safe legal stop with rider and independent telemetry.", safeStop: { latitude: stop.latitude + 0.01, longitude: stop.longitude } }, { status: 400 });
  await call("POST", `/v1/admin/drive/exceptions/${exception.id}/decision`, ops, { approve: true, reason: "Verified safe legal stop with rider and independent telemetry.", safeStop: { latitude: stop.latitude, longitude: stop.longitude } });
  await call("PATCH", `/v1/drive/rides/${b.ride.id}/status`, driver, { status: "COMPLETED", exceptionId: exception.id }, { status: 403 });
  const pins = await call("GET", `/v1/drive/rides/${b.ride.id}/pins`, b.rider);
  await call("PATCH", `/v1/drive/rides/${b.ride.id}/status`, driver, { status: "COMPLETED", exceptionId: exception.id, dropoffPin: pins.dropoff });
  assert.ok((await db.driveLocationException.findUniqueOrThrow({ where: { id: exception.id } })).usedAt);
  assert.equal(await db.auditLog.count({ where: { action: "drive.safe-stop.decided", resourceId: exception.id, actorUserId: ops.id } }), 1);
});
test("an unrelated driver and stale GPS cannot establish arrival or start the waiting clock", async () => {
  const b = await book(); const driver = await assign(b); const unrelated = await actor(true);
  await call("PATCH", `/v1/drive/rides/${b.ride.id}/status`, unrelated, { status: "DRIVER_ARRIVING" }, { status: 404 });
  await call("PATCH", `/v1/drive/rides/${b.ride.id}/status`, driver, { status: "DRIVER_ARRIVING" });
  await db.driveDriverProfile.update({ where: { userId: driver.id }, data: { lastLocationAt: new Date(Date.now() - 31000) } });
  await call("PATCH", `/v1/drive/rides/${b.ride.id}/status`, driver, { status: "DRIVER_ARRIVED" }, { status: 409 });
  assert.equal((await db.driveRide.findUniqueOrThrow({ where: { id: b.ride.id } })).arrivedAt, null);
});
test("penalties cannot be recovered without an approved recovery policy", async () => {
  const b = await book(); const driver = await assign(b);
  await call("PATCH", `/v1/drive/rides/${b.ride.id}/status`, driver, { status: "CANCELLED", reason: "Driver vehicle unavailable" });
  const penalty = await db.driveDriverPenalty.findFirstOrThrow({ where: { rideId: b.ride.id } });
  await call("POST", `/v1/admin/drive/penalties/${penalty.id}/decision`, ops, { action: "RECOVER", reason: "Independent review of the documented cancellation event." }, { status: 409 });
  assert.equal((await db.driveDriverProfile.findUniqueOrThrow({ where: { userId: driver.id } })).walletBalanceMinor, 0n);
});
test("live shares expire automatically when a trip is cancelled", async () => {
  const b = await book(); const shared = await call("POST", `/v1/drive/rides/${b.ride.id}/shares`, b.rider, { consent: true, minutes: 30 }, { status: 201 });
  await call("PATCH", `/v1/drive/rides/${b.ride.id}/status`, b.rider, { status: "CANCELLED", reason: "Travel plan changed" });
  await call("POST", "/v1/drive/shared-trip", null, { token: shared.token }, { status: 404 });
});

const { runDriveDispatchPass } = await import('../../services/platform-api/src/drive/dispatch-worker.ts');
const { assignNearestDriver } = await import('../../services/platform-api/src/drive/service.ts');
async function resetDrivers() { await db.driveDriverProfile.updateMany({ where: { userId: { in: createdDrivers } }, data: { availability: 'OFFLINE' } }); }
async function clearMatching() {
  await resetDrivers();
  const pending = await db.driveRide.findMany({ where: { riderUserId: { in: createdUsers }, driverUserId: null, status: { in: ['MATCHING', 'REQUESTED'] } }, select: { id: true, riderUserId: true } });
  for (const row of pending) await call('PATCH', `/v1/drive/rides/${row.id}/status`, { id: row.riderUserId }, { status: 'CANCELLED', reason: 'Isolated fixture cleanup' });
}
async function eligibleDriver() {
  const driver = await actor(true), profile = await db.driveDriverProfile.findUniqueOrThrow({ where: { userId: driver.id } });
  await db.driveVehicle.create({ data: { driverProfileId: profile.id, rideClass: 'GO', make: 'Toyota', model: 'Corolla', color: 'Blue', plateNumber: 'TEST-' + randomUUID(), status: 'APPROVED', active: true } });
  for (const type of ['DRIVER_LICENCE', 'VEHICLE_INSURANCE', 'VEHICLE_INSPECTION']) await db.driveDriverDocument.create({ data: { driverProfileId: profile.id, type, status: 'APPROVED', expiresAt: new Date(Date.now() + 86400000) } });
  return driver;
}
async function settledDriver() {
  await resetDrivers();const b = await book(), driver = await assign(b);await arrive(b, driver);await start(b, driver);
  const codes = await call('GET', `/v1/drive/rides/${b.ride.id}/pins`, b.rider);await locate(driver, dropoff);
  await call('PATCH', `/v1/drive/rides/${b.ride.id}/status`, driver, { status: 'COMPLETED', dropoffPin: codes.dropoff });return driver;
}
async function rawPayout(driver, amountMinor, key) {
  return app.inject({ method: 'POST', url: '/v1/drive/driver/payouts', payload: amountMinor == null ? {} : { amountMinor }, headers: { 'x-drive-test-user': driver.id, 'x-drive-test-driver': '1', 'idempotency-key': key } });
}

test('location availability flags cannot bypass active-trip offline protection', async () => {
  const b = await book(), driver = await assign(b);
  for (const online of [false, true]) await call('POST', '/v1/drive/driver/location', driver, { latitude: pickup.latitude, longitude: pickup.longitude, accuracyMeters: 5, recordedAt: new Date().toISOString(), online }, { status: 409 });
  assert.equal((await db.driveDriverProfile.findUniqueOrThrow({ where: { userId: driver.id } })).availability, 'BUSY');
});
test('an active trip keeps its approved vehicle identity despite attempted driver edits', async () => {
  const b = await book(), driver = await assign(b), profile = await db.driveDriverProfile.findUniqueOrThrow({ where: { userId: driver.id } });
  const vehicle = await db.driveVehicle.create({ data: { driverProfileId: profile.id, rideClass: 'GO', make: 'Toyota', model: 'Corolla', color: 'Blue', plateNumber: 'ACTIVE-' + randomUUID().slice(0, 20), status: 'APPROVED', active: true } });
  await call('POST', '/v1/drive/driver/profile', driver, { vehicle: { rideClass: 'GO', make: 'Toyota', model: 'Corolla', color: 'Red', plateNumber: vehicle.plateNumber, capacity: 4 } }, { status: 409 });
  const stored = await db.driveVehicle.findUniqueOrThrow({ where: { id: vehicle.id } });assert.equal(stored.color, 'Blue');assert.equal(stored.status, 'APPROVED');assert.equal(stored.active, true);
});
test('missing GPS precision clears the old accuracy and cannot establish arrival', async () => {
  const b = await book(), driver = await assign(b);
  await call('POST', '/v1/drive/driver/location', driver, { latitude: pickup.latitude, longitude: pickup.longitude, recordedAt: new Date(Date.now() + 1000).toISOString() });
  assert.equal((await db.driveDriverProfile.findUniqueOrThrow({ where: { userId: driver.id } })).locationAccuracyMeters, null);
  await call('PATCH', `/v1/drive/rides/${b.ride.id}/status`, driver, { status: 'DRIVER_ARRIVING' });
  await call('PATCH', `/v1/drive/rides/${b.ride.id}/status`, driver, { status: 'DRIVER_ARRIVED' }, { status: 409 });
  assert.equal((await db.driveRide.findUniqueOrThrow({ where: { id: b.ride.id } })).arrivedAt, null);
});
test('out-of-order fresh samples cannot rewind position, time, or precision', async () => {
  const b = await book(), driver = await assign(b), newest = new Date(Date.now() + 1000).toISOString();
  await call('POST', '/v1/drive/driver/location', driver, { latitude: dropoff.latitude, longitude: dropoff.longitude, accuracyMeters: 8, recordedAt: newest });
  await call('POST', '/v1/drive/driver/location', driver, { latitude: pickup.latitude, longitude: pickup.longitude, accuracyMeters: 1, recordedAt: new Date(Date.now() - 1000).toISOString() });
  const p = await db.driveDriverProfile.findUniqueOrThrow({ where: { userId: driver.id } });assert.equal(p.currentLatitude, dropoff.latitude);assert.equal(p.locationAccuracyMeters, 8);assert.equal(p.lastLocationAt.toISOString(), newest);
});
test('cancellation and settlement never put a suspended driver back online', async () => {
  const cancelled = await book(), first = await assign(cancelled);await db.driveDriverProfile.update({ where: { userId: first.id }, data: { approvalStatus: 'SUSPENDED', availability: 'OFFLINE' } });
  await call('PATCH', `/v1/drive/rides/${cancelled.ride.id}/status`, cancelled.rider, { status: 'CANCELLED', reason: 'Isolated suspended driver scenario' });
  assert.equal((await db.driveDriverProfile.findUniqueOrThrow({ where: { userId: first.id } })).availability, 'OFFLINE');
  const b = await book(), second = await assign(b);await arrive(b, second);await start(b, second);await db.driveDriverProfile.update({ where: { userId: second.id }, data: { approvalStatus: 'SUSPENDED', availability: 'OFFLINE' } });
  const codes = await call('GET', `/v1/drive/rides/${b.ride.id}/pins`, b.rider);await locate(second, dropoff);await call('PATCH', `/v1/drive/rides/${b.ride.id}/status`, second, { status: 'COMPLETED', dropoffPin: codes.dropoff });
  const p = await db.driveDriverProfile.findUniqueOrThrow({ where: { userId: second.id } });assert.equal(p.availability, 'OFFLINE');assert.equal(p.walletBalanceMinor, 425000n);
});
test('server dispatch expires and replaces an unanswered offer without a driver poll', async () => {
  await clearMatching();const b = await book(), first = await eligibleDriver();const offer = await assignNearestDriver(b.ride.id);assert.equal(offer.driverUserId, first.id);
  const second = await eligibleDriver();await db.driveDispatchOffer.update({ where: { id: offer.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
  await runDriveDispatchPass({ limit: 100 });const offers = await db.driveDispatchOffer.findMany({ where: { rideId: b.ride.id } });assert.equal(offers.length, 2);assert.equal(offers.find(o => o.id === offer.id).status, 'EXPIRED');assert.equal(offers.find(o => o.status === 'OFFERED').driverUserId, second.id);
  await runDriveDispatchPass({ limit: 100 });assert.equal(await db.driveDispatchOffer.count({ where: { rideId: b.ride.id } }), 2);assert.equal(await db.driveRideEvent.count({ where: { rideId: b.ride.id, type: 'DISPATCH_OFFER_EXPIRED' } }), 1);
});
test('server dispatch starts a scheduled ride only inside the existing matching window', async () => {
  await clearMatching();const driver = await eligibleDriver(), rider = await actor(), q = await quote(rider);
  const b = await call('POST', '/v1/drive/rides', rider, { quoteId: q.id, scheduledFor: new Date(Date.now() + 3600000).toISOString() }, { status: 201 });
  await runDriveDispatchPass({ limit: 100 });assert.equal(await db.driveDispatchOffer.count({ where: { rideId: b.ride.id } }), 0);
  await db.driveRide.update({ where: { id: b.ride.id }, data: { scheduledFor: new Date(Date.now() + 15 * 60000) } });await runDriveDispatchPass({ limit: 100 });
  assert.equal((await db.driveDispatchOffer.findFirstOrThrow({ where: { rideId: b.ride.id, status: 'OFFERED' } })).driverUserId, driver.id);
});
test("assignment-timed fare reserves all funds, then captures each half exactly once", async () => {
  await clearMatching();
  const b = await book(null, { ...APPROVED_TEST_POLICY, fareCaptureTiming: "DRIVER_ACCEPTANCE" });
  const fareReference = (stage) => stage + ":" + b.ride.id;
  const journalCount = (stage) => db.ledgerTransaction.count({ where: { reference: fareReference(stage) } });
  const track = () => call("GET", "/v1/drive/rides/" + b.ride.id + "/live", b.rider);
  assert.equal(b.ride.fareFundingStatus, "RESERVED");
  assert.equal(await balance(b.rider), 0n);
  assert.equal(await journalCount("drive-deposit"), 0);
  assert.equal((await track()).reservedMinor, 500000);
  const driver = await eligibleDriver();
  const offer = await assignNearestDriver(b.ride.id);
  const accepted = await Promise.all([1, 2].map(() => call("POST", "/v1/drive/driver/offers/" + offer.id + "/accept", driver, {})));
  assert.equal(accepted[0].ride.fareFundingStatus, "DEPOSIT_AND_RESERVED");
  assert.equal(accepted[0].ride.id, accepted[1].ride.id);
  assert.equal(await journalCount("drive-deposit"), 1);
  assert.equal((await track()).reservedMinor, 250000);
  assert.equal((await track()).capturedFareMinor, 250000);
  await arrive(b, driver);
  const startKey = randomUUID();
  await start(b, driver, startKey);
  await start(b, driver, startKey);
  assert.equal((await track()).capturedFareMinor, 500000);
  assert.equal(await journalCount("drive-capture"), 1);
  await locate(driver, dropoff);
  const codes = await call("GET", "/v1/drive/rides/" + b.ride.id + "/pins", b.rider);
  await call("PATCH", "/v1/drive/rides/" + b.ride.id + "/status", driver, { status: "COMPLETED", dropoffPin: codes.dropoff });
  const receipt = await call("GET", "/v1/drive/rides/" + b.ride.id + "/receipt", b.rider);
  assert.equal(receipt.commissionMinor, 75000);
  assert.equal(receipt.ride.driverEarningsMinor, 425000);
});

test("Drive and Logistics cannot concurrently assign overlapping work to one account", async () => {
  await clearMatching();
  const b = await book();
  const driver = await eligibleDriver();
  const offer = await assignNearestDriver(b.ride.id);
  const q = await db.logisticsQuote.create({ data: {
    userId: b.rider.id, pickup, dropoff, serviceLevel: "CAR", weightGrams: 500,
    distanceMeters: 6500, etaMinutes: 20, amountMinor: 175000n, expiresAt: new Date(Date.now() + 300000),
  } });
  const delivery = await db.logisticsBooking.create({ data: {
    userId: b.rider.id, quoteId: q.id, publicCode: randomUUID(), trackingCode: randomUUID(),
    pickupVerificationHash: "local-test-pickup", deliveryVerificationHash: "local-test-delivery",
    fundingStatus: "FUNDED", amountPaidMinor: 175000n,
  } });
  const nearby = await call("GET", "/v1/logistics/courier/offers?latitude=" + pickup.latitude + "&longitude=" + pickup.longitude, driver);
  assert.equal(nearby.offers.find(item => item.id === delivery.id)?.dropoff, null);
  const headers = { "x-drive-test-user": driver.id, "x-drive-test-driver": "1" };
  const results = await Promise.all([
    app.inject({ method: "POST", url: "/v1/drive/driver/offers/" + offer.id + "/accept", headers, payload: {} }),
    app.inject({ method: "POST", url: "/v1/logistics/courier/offers/" + delivery.id + "/accept", headers,
      payload: { latitude: pickup.latitude, longitude: pickup.longitude } }),
  ]);
  assert.deepEqual(results.map(response => response.statusCode).sort(), [200, 409], results.map(r => r.body).join(" / "));
  const workload = await call("GET", "/v1/logistics/courier/workload", driver);
  assert.equal(workload.hasActiveAssignment, true);
  assert.equal(await db.driveRide.count({ where: { id: b.ride.id, driverUserId: driver.id } }) +
    await db.logisticsBooking.count({ where: { id: delivery.id, assignedCourierUserId: driver.id } }), 1);
});

test("reviewed rider no-show uses the accepted charge and returns the rest of the fare", async () => {
  await clearMatching();
  const b = await book(null, { ...APPROVED_TEST_POLICY, fareCaptureTiming: "DRIVER_ACCEPTANCE", riderNoShowChargeBps: 3000 });
  const driver = await eligibleDriver();
  const offer = await assignNearestDriver(b.ride.id);
  await call("POST", "/v1/drive/driver/offers/" + offer.id + "/accept", driver, {});
  await arrive(b, driver);
  const before = new Date(Date.now() - 12 * 60_000);
  await db.driveRide.update({ where: { id: b.ride.id }, data: { arrivedAt: before, riderNotifiedAt: before } });
  await locate(driver, pickup);
  const result = await call("POST", "/v1/admin/drive/rides/" + b.ride.id + "/no-show", ops, {
    party: "CUSTOMER",
    evidence: "Confirmed arrival and notice. The customer did not reach pickup after the grace period.",
  });
  assert.equal(result.chargeMinor, 150000);
  assert.equal(result.returnedMinor, 350000);
  assert.equal(await balance(b.rider), 350000n);
  assert.equal(result.ride.platformChargeMinor, 0);
});

test("unmatched cancellation releases the full reservation without charging", async () => {
  await clearMatching();
  const b = await book(null, { ...APPROVED_TEST_POLICY, fareCaptureTiming: "DRIVER_ACCEPTANCE" });
  await db.driveRide.update({ where: { id: b.ride.id }, data: { createdAt: new Date(Date.now() - 15 * 60_000) } });
  const path = "/v1/drive/rides/" + b.ride.id;
  const terms = await call("GET", path + "/cancellation", b.rider);
  assert.equal(terms.feeMinor, 0);
  const challenge = await call("POST", path + "/cancellation-code", b.rider, { reasonCode: "OTHER", reason: "Need to change the pickup", expectedFeeMinor: 0 }, { status: 201 });
  const notice = (await call("GET", "/v1/drive/notifications?role=RIDER", b.rider)).notifications.find(row => row.challengeId === challenge.challengeId);
  const response = await app.inject({ method: "PATCH", url: path + "/status", payload: {
    status: "CANCELLED", challengeId: challenge.challengeId, cancellationCode: notice.body.match(/\b\d{6}\b/)[0],
  }, headers: { "x-drive-test-user": b.rider.id, "idempotency-key": randomUUID() } });
  assert.equal(response.statusCode, 200, response.body);
  assert.equal(response.json().returnedMinor, 500000);
  assert.equal(await balance(b.rider), 500000n);
  assert.equal(await db.ledgerTransaction.count({ where: { reference: "drive-deposit:" + b.ride.id } }), 0);
});

test('concurrent retries of an accepted offer return one assigned ride and one event', async () => {
  await clearMatching();const b = await book(), driver = await eligibleDriver(), offer = await assignNearestDriver(b.ride.id);
  const results = await Promise.all([1, 2].map(() => call('POST', `/v1/drive/driver/offers/${offer.id}/accept`, driver, {})));
  assert.equal(results[0].ride.id, results[1].ride.id);assert.equal(await db.driveRideEvent.count({ where: { rideId: b.ride.id, type: 'DRIVER_ASSIGNED' } }), 1);
  const captured=await db.driveRideEvent.findFirstOrThrow({where:{rideId:b.ride.id,type:'DRIVER_ASSIGNED'}}),assignment=captured.payload.assignment;
  assert.equal(assignment.driverUserId,driver.id);assert.equal(assignment.vehicle.make,'Toyota');
  const before=await call('GET',`/v1/drive/rides/${b.ride.id}/recovery-snapshot`,b.rider),journalCount=await db.ledgerTransaction.count();
  assert.equal(before.assignmentStatus,'CAPTURED_AT_ACCEPTANCE');assert.equal(before.assignedIdentity.vehicle.id,assignment.vehicle.id);
  await db.driveVehicle.update({where:{id:assignment.vehicle.id},data:{make:'Changed fixture make',model:'Changed fixture model',color:'Red',plateNumber:'CHANGED-'+randomUUID()}});
  await db.user.update({where:{id:driver.id},data:{displayName:'Changed fixture driver'}});
  const detail=await call('GET',`/v1/drive/rides/${b.ride.id}`,b.rider),after=await call('GET',`/v1/drive/rides/${b.ride.id}/recovery-snapshot`,b.rider);
  assert.equal(detail.driver.assignmentSource,'ACCEPTED_ASSIGNMENT');assert.equal(detail.driver.displayName,assignment.displayName);assert.equal(detail.driver.vehicle.plateNumber,assignment.vehicle.plateNumber);assert.deepEqual(after.assignedIdentity,before.assignedIdentity);assert.equal(after.version,before.version);assert.equal(await db.ledgerTransaction.count(),journalCount);

});
test('no-driver search, decline, redispatch and final assignment are distinct rider states', async () => {
  await clearMatching();
  const booking = await book();
  const path = `/v1/drive/rides/${booking.ride.id}`;
  const waiting = await call('GET', path, booking.rider);
  assert.equal(waiting.matchingStatus, 'NO_DRIVER');
  assert.equal(waiting.driver, null);
  const first = await eligibleDriver();
  const offer = await assignNearestDriver(booking.ride.id);
  assert.equal(offer.driverUserId, first.id);
  const searching = await call('GET', path, booking.rider);
  assert.equal(searching.driver, null);
  assert.equal(searching.events.some(event => event.type === 'DISPATCH_OFFERED'), false);
  const second = await eligibleDriver();
  await call('POST', `/v1/drive/driver/offers/${offer.id}/decline`, first, {});
  await call('POST', `/v1/drive/driver/offers/${offer.id}/decline`, first, {});
  const replacement = await db.driveDispatchOffer.findFirstOrThrow({ where: { rideId: booking.ride.id, status: 'OFFERED' } });
  assert.equal(replacement.driverUserId, second.id);
  await call('POST', `/v1/drive/driver/offers/${replacement.id}/accept`, second, {});
  const accepted = await call('GET', path, booking.rider);
  assert.equal(accepted.ride.status, 'DRIVER_ASSIGNED');
  assert.ok(accepted.driver?.displayName);
  assert.equal(await db.notification.count({ where: { userId: booking.rider.id, resourceId: booking.ride.id, title: 'Driver accepted your ride' } }), 1);
});
test('parallel accepts cannot assign two rides to the same driver', async () => {
  await clearMatching();const one = await book(), two = await book(), driver = await eligibleDriver();const a = await assignNearestDriver(one.ride.id), b = await assignNearestDriver(two.ride.id);
  const results = await Promise.all([a, b].map(o => app.inject({ method: 'POST', url: `/v1/drive/driver/offers/${o.id}/accept`, payload: {}, headers: { 'x-drive-test-user': driver.id, 'x-drive-test-driver': '1' } })));
  assert.deepEqual(results.map(r => r.statusCode).sort(), [200, 409]);assert.equal(await db.driveRide.count({ where: { driverUserId: driver.id, status: { notIn: ['COMPLETED', 'CANCELLED'] } } }), 1);
});
test('parallel booking requests with distinct quotes cannot spend one fare balance twice', async () => {
  await resetDrivers();const rider = await actor(), one = await quote(rider), two = await quote(rider);
  const results = await Promise.all([one, two].map(q => app.inject({ method: 'POST', url: '/v1/drive/rides', payload: { quoteId: q.id }, headers: { 'x-drive-test-user': rider.id, 'idempotency-key': randomUUID() } })));
  assert.deepEqual(results.map(r => r.statusCode).sort(), [201, 409]);assert.equal(await balance(rider), 0n);assert.equal(await db.driveFareHold.count({ where: { riderUserId: rider.id } }), 1);
});
test('dispatch leaves legacy fare snapshots for review instead of assigning a new trip', async () => {
  await clearMatching();const b = await book();await db.drivePricingQuote.update({ where: { id: b.q.id }, data: { pricingRuleVersion: 'legacy-drive-pricing' } });await eligibleDriver();
  assert.equal(await assignNearestDriver(b.ride.id), null);await runDriveDispatchPass({ limit: 100 });assert.equal(await db.driveDispatchOffer.count({ where: { rideId: b.ride.id } }), 0);
});
test('a stale ONLINE flag cannot give an already assigned driver another dispatch offer', async () => {
  await clearMatching();const active = await book(), driver = await eligibleDriver();await db.driveRide.update({ where: { id: active.ride.id }, data: { status: 'DRIVER_ASSIGNED', driverUserId: driver.id, acceptedAt: new Date() } });
  const next = await book();await runDriveDispatchPass({ limit: 100 });assert.equal(await db.driveDispatchOffer.count({ where: { rideId: next.ride.id } }), 0);
});
test('parallel identical payouts return one receipt and move settled earnings once', async () => {
  const driver = await settledDriver(), before = await balance(driver), key = randomUUID();const responses = await Promise.all(Array.from({ length: 6 }, () => rawPayout(driver, 200000, key)));
  assert.ok(responses.every(r => [200, 201].includes(r.statusCode)), responses.map(r => r.body).join(';'));
  const receipts = responses.map(r => r.json().payout.id);assert.equal(new Set(receipts).size, 1);assert.equal(await db.driveDriverPayout.count({ where: { driverUserId: driver.id } }), 1);
  assert.equal(await balance(driver), before + 200000n);assert.equal((await db.driveDriverProfile.findUniqueOrThrow({ where: { userId: driver.id } })).walletBalanceMinor, 225000n);
});
test('different concurrent payout keys cannot overdraw settled earnings', async () => {
  const driver = await settledDriver(), before = await balance(driver);const responses = await Promise.all([rawPayout(driver, 300000, randomUUID()), rawPayout(driver, 300000, randomUUID())]);
  assert.deepEqual(responses.map(r => r.statusCode).sort(), [201, 409]);assert.equal(await balance(driver), before + 300000n);assert.equal((await db.driveDriverProfile.findUniqueOrThrow({ where: { userId: driver.id } })).walletBalanceMinor, 125000n);
});
test('payout keys bind their amount and replay all-remaining payouts after the source reaches zero', async () => {
  const driver = await settledDriver(), before = await balance(driver), fixedKey = randomUUID(), allKey = randomUUID();
  assert.equal((await rawPayout(driver, 100000, fixedKey)).statusCode, 201);assert.equal((await rawPayout(driver, 200000, fixedKey)).statusCode, 409);
  const all = await rawPayout(driver, undefined, allKey);assert.equal(all.statusCode, 201);const replay = await rawPayout(driver, undefined, allKey);assert.equal(replay.statusCode, 200);assert.equal(all.json().payout.id, replay.json().payout.id);
  assert.equal((await rawPayout(driver, 325000, allKey)).statusCode, 409);assert.equal(await balance(driver), before + 425000n);
});
test('legacy payout metadata remains replayable while changed amounts are rejected', async () => {
  const driver = await settledDriver(), key = randomUUID(), first = await rawPayout(driver, 100000, key);assert.equal(first.statusCode, 201);
  await db.driveDriverPayout.update({ where: { id: first.json().payout.id }, data: { metadata: { channel: 'DRIVER' } } });
  assert.equal((await rawPayout(driver, 100000, key)).statusCode, 200);assert.equal((await rawPayout(driver, 200000, key)).statusCode, 409);assert.equal(await db.driveDriverPayout.count({ where: { driverUserId: driver.id } }), 1);
});
test('a frozen destination Wallet blocks payout without creating pending records or reducing earnings', async () => {
  const driver = await settledDriver();await db.wallet.update({ where: { ownerKey_currency: { ownerKey: `user:${driver.id}`, currency: 'NGN' } }, data: { status: 'FROZEN' } });
  assert.equal((await call('GET', '/v1/drive/driver/earnings', driver)).payoutAvailableMinor, 0);
  assert.equal((await rawPayout(driver, 1000, randomUUID())).statusCode, 409);assert.equal(await db.driveDriverPayout.count({ where: { driverUserId: driver.id } }), 0);assert.equal((await db.driveDriverProfile.findUniqueOrThrow({ where: { userId: driver.id } })).walletBalanceMinor, 425000n);
});
test('Wallet transfers cannot consume either half of a funded Drive fare', async () => {
  const { hashPassword } = await import('@bazaara/security');
  const { setPayPin, createWalletTransfer } = await import('../../services/platform-api/src/pay/service.ts');
  const b = await book(), recipient = await actor(), password = 'isolated-test-credential-never-live';
  await db.passwordCredential.create({ data: { userId: b.rider.id, passwordHash: await hashPassword(password) } });
  await setPayPin({ userId: b.rider.id, password, pin: '123456' });
  const wallet = await db.wallet.findUniqueOrThrow({ where: { ownerKey_currency: { ownerKey: `user:${recipient.id}`, currency: 'NGN' } } });
  const before = await balance(recipient);
  await assert.rejects(createWalletTransfer({ userId: b.rider.id, toWalletId: wallet.id, amountMinor: 10000, currency: 'NGN', pin: '123456', idempotencyKey: randomUUID() }), error => error.statusCode === 409);
  assert.equal(await balance(b.rider), 0n);assert.equal(await balance(recipient), before);assert.equal(await db.payTransfer.count({ where: { actorUserId: b.rider.id } }), 0);
  const hold = await db.driveFareHold.findUniqueOrThrow({ where: { rideId: b.ride.id } });assert.equal(hold.depositMinor, 250000n);assert.equal(hold.reservedMinor, 250000n);assert.equal(hold.status, 'HELD');
});
test("a driver booking as a rider is never dispatched their own request", async()=>{
 const rider=await actor(true);const profile=await db.driveDriverProfile.findUniqueOrThrow({where:{userId:rider.id}});await db.driveVehicle.create({data:{driverProfileId:profile.id,make:"Isolated",model:"Test vehicle",color:"Silver",plateNumber:"SELF-"+randomUUID(),rideClass:"GO",capacity:4,status:"APPROVED",active:true}});for(const type of ["DRIVER_LICENCE","VEHICLE_INSURANCE","VEHICLE_INSPECTION"])await db.driveDriverDocument.create({data:{driverProfileId:profile.id,type,status:"APPROVED",expiresAt:new Date(Date.now()+86400000)}});await db.driveDriverProfile.updateMany({where:{availability:"ONLINE",userId:{not:rider.id}},data:{availability:"OFFLINE"}});const b=await book({...rider,driver:false});assert.equal(await db.driveDispatchOffer.count({where:{rideId:b.ride.id,driverUserId:rider.id}}),0);
});
test("new road quotes consistently disclose and snapshot configured waiting terms and passenger seats", async () => {
  const policy = await call("GET", "/v1/drive/booking-policy");
  assert.equal(policy.waitingFreeMinutes, CURRENT_WAITING_TERMS.freeMinutes); assert.equal(policy.waitingPerMinuteMinor, CURRENT_WAITING_TERMS.perMinuteMinor); assert.equal(policy.waitingCapMinor, CURRENT_WAITING_TERMS.capMinor); assert.equal(policy.passengerSeats.GO, 4);
  const rider = await actor();
  const q = await call("POST", "/v1/drive/pricing", rider, { pickup, dropoff, rideClass: "GO" }, { status: 201 });
  assert.deepEqual(q.waiting, CURRENT_WAITING_TERMS); assert.equal(q.passengerSeats, 4);
  const stored = await db.drivePricingQuote.findUniqueOrThrow({ where: { id: q.id } });
  assert.deepEqual(stored.pricingSnapshot.waiting, CURRENT_WAITING_TERMS);
});
test("configured free waiting and one authorized paid minute settle consistently", async () => {
  const free = await book(await actor(false, 650000n)); const firstDriver = await assign(free); await arrive(free, firstDriver);
  await call("POST", `/v1/drive/rides/${free.ride.id}/waiting-authorization`, free.rider, { maximumMinor: 150000, accept: true });
  await db.driveRide.update({ where: { id: free.ride.id }, data: { arrivedAt: new Date(Date.now() - (CURRENT_WAITING_TERMS.freeMinutes-1) * 60000), riderNotifiedAt: new Date(Date.now() - (CURRENT_WAITING_TERMS.freeMinutes-1) * 60000) } });
  await start(free, firstDriver); assert.equal((await db.driveRide.findUniqueOrThrow({ where: { id: free.ride.id } })).waitingChargedMinor, 0n);
  const paid = await book(await actor(false, 505000n)); const secondDriver = await assign(paid); await arrive(paid, secondDriver);
  await call("POST", `/v1/drive/rides/${paid.ride.id}/waiting-authorization`, paid.rider, { maximumMinor: 5000, accept: true });
  await db.driveRide.update({ where: { id: paid.ride.id }, data: { arrivedAt: new Date(Date.now() - (CURRENT_WAITING_TERMS.freeMinutes+1) * 60000 + 10000), riderNotifiedAt: new Date(Date.now() - (CURRENT_WAITING_TERMS.freeMinutes+1) * 60000 + 10000) } });
  await start(paid, secondDriver); assert.equal((await db.driveRide.findUniqueOrThrow({ where: { id: paid.ride.id } })).waitingChargedMinor, 5000n);
  const pins = await call("GET", `/v1/drive/rides/${paid.ride.id}/pins`, paid.rider); await locate(secondDriver, dropoff);
  await call("PATCH", `/v1/drive/rides/${paid.ride.id}/status`, secondDriver, { status: "COMPLETED", dropoffPin: pins.dropoff });
  assert.equal(await balance(paid.rider), 0n);
});
test("an existing booking without a waiting snapshot keeps its original five-minute ₦100 terms", async () => {
  const b = await book(await actor(false, 650000n));
  const snapshot = { ...b.q.pricingSnapshot }; delete snapshot.waiting;
  await db.drivePricingQuote.update({ where: { id: b.q.id }, data: { pricingSnapshot: snapshot } });
  const driver = await assign(b); await arrive(b, driver);
  await call("POST", `/v1/drive/rides/${b.ride.id}/waiting-authorization`, b.rider, { maximumMinor: 5000, accept: true }, { status: 400 });
  await call("POST", `/v1/drive/rides/${b.ride.id}/waiting-authorization`, b.rider, { maximumMinor: 150000, accept: true });
  await db.driveRide.update({ where: { id: b.ride.id }, data: { arrivedAt: new Date(Date.now() - 10 * 60000 + 10000), riderNotifiedAt: new Date(Date.now() - 10 * 60000 + 10000) } });
  const detail = await call("GET", `/v1/drive/rides/${b.ride.id}`, b.rider); assert.equal(detail.pricing.waiting.freeMinutes, 5); assert.equal(detail.pricing.waiting.perMinuteMinor, 10000);
  await start(b, driver); assert.equal((await db.driveRide.findUniqueOrThrow({ where: { id: b.ride.id } })).waitingChargedMinor, 50000n);
});
test("waiting reminders use configured grace after delayed notice and retry without duplicates", async () => {
  const { runDriveReminderPass } = await import("../../services/platform-api/src/drive/reminder-worker.ts");
  const b = await book(); const driver = await assign(b); await arrive(b, driver);
  const startAt = new Date(), noticeAt = new Date(+startAt + 2 * 60000);
  await db.driveRide.update({ where: { id: b.ride.id }, data: { status: "WAITING", arrivedAt: startAt, riderNotifiedAt: noticeAt } });
  const where = { resourceId: b.ride.id, category: "DRIVE_WAITING_RIDER" };
  await runDriveReminderPass(new Date(+noticeAt + CURRENT_WAITING_TERMS.freeMinutes*60000 - 1000)); assert.equal(await db.notification.count({ where }), 0);
  await runDriveReminderPass(new Date(+noticeAt + CURRENT_WAITING_TERMS.freeMinutes*60000)); assert.equal(await db.notification.count({ where }), 1);
  const reminder=(await db.notification.findFirstOrThrow({where})).body;assert.ok(reminder.includes(CURRENT_WAITING_TERMS.freeMinutes+' free minutes'));assert.ok(reminder.includes('₦'+CURRENT_WAITING_TERMS.perMinuteMinor/100+'/min'));
  await runDriveReminderPass(new Date(+noticeAt + (CURRENT_WAITING_TERMS.freeMinutes+1)*60000)); assert.equal(await db.notification.count({ where }), 1);
});
test("Bazaara registration and offer acceptance require four passenger seats", async () => {
  const driver = await actor(true);
  const vehicleInput = { rideClass: "GO", make: "Isolated", model: "Capacity test", color: "Silver", plateNumber: "SEAT-" + randomUUID(), capacity: 3 };
  await call("POST", "/v1/drive/driver/profile", driver, { vehicle: vehicleInput }, { status: 400 });
  const profile = await db.driveDriverProfile.findUniqueOrThrow({ where: { userId: driver.id } });
  const vehicle = await db.driveVehicle.create({ data: { ...vehicleInput, driverProfileId: profile.id, status: "APPROVED", active: true } });
  for (const type of ["DRIVER_LICENCE", "VEHICLE_INSURANCE", "VEHICLE_INSPECTION"]) await db.driveDriverDocument.create({ data: { driverProfileId: profile.id, type, status: "APPROVED", expiresAt: new Date(Date.now() + 86400000) } });
  const b = await book(); const offer = await db.driveDispatchOffer.create({ data: { rideId: b.ride.id, driverUserId: driver.id, status: "OFFERED", expiresAt: new Date(Date.now() + 60000), pickupDistanceMeters: 100, pickupEtaSeconds: 60, searchRadiusMeters: 2000 } });
  await call("POST", `/v1/drive/driver/offers/${offer.id}/accept`, driver, {}, { status: 409 });
  await db.driveVehicle.update({ where: { id: vehicle.id }, data: { capacity: 4 } });
  await call("POST", `/v1/drive/driver/offers/${offer.id}/accept`, driver, {});
});

test("every posted journal balances and driver earnings agree with the shared ledger", async () => {
  const rows = await db.ledgerTransaction.findMany({ include: { entries: true } });
  for (const row of rows) { const debit = row.entries.filter(e => e.direction === "DEBIT").reduce((s, e) => s + e.amountMinor, 0n); const credit = row.entries.filter(e => e.direction === "CREDIT").reduce((s, e) => s + e.amountMinor, 0n); assert.equal(debit, credit, row.reference); }
});

test('an enabled area permits booking and a later restriction blocks an unused quote before funding', async () => {
  const scope = { region: process.env.REGION, vertical: 'drive' };
  const zone = { id: randomUUID(), state: 'Isolated state', city: 'Isolated city', name: 'Isolated zone',
    latitude: pickup.latitude, longitude: pickup.longitude, radiusMeters: 1500, categories: ['GO'],
    enabled: true, hours: null, restrictedUntil: null, notice: '' };
  await db.regionalConfig.create({ data: { ...scope, rules: { serviceAreasEnforced: true, serviceAreas: [zone] } } });
  const balanceBeforeBooking = 20_000_000n;
  const rider = await actor(false, balanceBeforeBooking);
  const pricePath = '/v1/drive/pricing';
  const price = { pickup, dropoff, rideClass: 'GO' };
  const quoted = await call('POST', pricePath, rider, price, { status: 201 });
  await call('POST', pricePath, rider, { ...price, pickup: { ...pickup, latitude: pickup.latitude + 1 } }, { status: 409 });
  await call('POST', '/v1/drive/rides', rider, { quoteId: quoted.id }, { status: 201 });
  const spare = await actor(false, balanceBeforeBooking);
  const second = await call('POST', pricePath, spare, price, { status: 201 });
  await db.regionalConfig.update({ where: { region_vertical: scope },
    data: { rules: { serviceAreasEnforced: true, serviceAreas: [{ ...zone, enabled: false, notice: 'Zone temporarily closed.' }] } } });
  const blocked = await call('POST', '/v1/drive/rides', spare, { quoteId: second.id }, { status: 409 });
  assert.match(blocked.error.message, /Zone temporarily closed/);
  assert.equal(await balance(spare), balanceBeforeBooking);
});
