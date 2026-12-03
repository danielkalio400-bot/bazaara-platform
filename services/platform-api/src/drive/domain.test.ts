import assert from "node:assert/strict";
import test from "node:test";
import { basisPoints, cancellationAmounts, CURRENT_WAITING_TERMS, LEGACY_WAITING_TERMS, snapshotWaitingTerms, createPins, matchesPin, openPins, splitBooking, validateTelemetry, waitingFee } from "./domain.js";
import {assertLivePolicy, priceWithPolicy} from "./policy.js";
import {TEST_POLICY} from "./test-fixtures/policy.js";

test("50/50 stages preserve every minor unit, including odd fares", () => {
  assert.deepEqual(splitBooking(500000n), { depositMinor: 250000n, reservedMinor: 250000n });
  assert.deepEqual(splitBooking(500001n), { depositMinor: 250000n, reservedMinor: 250001n });
});
test("customer cancellation is 20/80 and driver faults return 100%", () => {
  assert.deepEqual(cancellationAmounts(500000n, "CUSTOMER"), { chargeMinor: 100000n, returnedMinor: 400000n, platformCommissionMinor: 0n });
  assert.equal(cancellationAmounts(500000n, "DRIVER").returnedMinor, 500000n);
  assert.equal(basisPoints(500000n, 1500), 75000n);
  assert.equal(basisPoints(500000n, 3000), 150000n);
});
test("waiting follows the free period and stays capped indefinitely", () => {
  const start = new Date("2026-10-21T12:00:00Z");
  for (const [minutes, expected] of [[5, 0], [6, 5000], [7, 10000], [8, 15000], [15, 50000], [20, 75000], [34, 145000], [35, 150000], [1000, 150000]]) {
    assert.equal(waitingFee(start, start, new Date(+start + minutes! * 60000), "STARTED_MINUTE"), BigInt(expected!));
  }
  assert.equal(waitingFee(start, null, new Date(+start + 600000), "STARTED_MINUTE"), 0n);
  assert.equal(waitingFee(start, start, new Date(+start + 300001), "STARTED_MINUTE"), 5000n);
  assert.equal(waitingFee(start, start, new Date(+start + 300001), "COMPLETED_MINUTE"), 0n);
  assert.equal(waitingFee(start, start, new Date(+start + 360000), "COMPLETED_MINUTE"), 5000n);
});
test("arrival notification delays the start of the waiting clock", () => {
  const arrival = new Date("2026-10-21T12:00:00Z"), notified = new Date(+arrival + 120000);
  assert.equal(waitingFee(arrival, notified, new Date(+arrival + 420000), "STARTED_MINUTE"), 0n);
  assert.equal(waitingFee(arrival, notified, new Date(+arrival + 480000), "STARTED_MINUTE"), 5000n);
});
test("existing quotes retain the accepted waiting policy and malformed terms fail closed", () => {
  assert.deepEqual(snapshotWaitingTerms({ policy: {} }), LEGACY_WAITING_TERMS);
  assert.deepEqual(snapshotWaitingTerms({ waiting: CURRENT_WAITING_TERMS }), CURRENT_WAITING_TERMS);
  const start = new Date("2026-10-31T12:00:00Z"), now = new Date(+start + 7 * 60000);
  assert.equal(waitingFee(start, start, now, "STARTED_MINUTE", snapshotWaitingTerms({})), 20000n);
  assert.equal(waitingFee(start, start, now, "STARTED_MINUTE", CURRENT_WAITING_TERMS), 10000n);
  const acceptedSevenMinuteQuote = snapshotWaitingTerms({ waiting: { freeMinutes: 7, perMinuteMinor: 5000, capMinor: 150000 } });
  assert.equal(waitingFee(start, start, now, "STARTED_MINUTE", acceptedSevenMinuteQuote), 0n);
  for (const waiting of [null, {}, { freeMinutes: -1, perMinuteMinor: 5000, capMinor: 150000 }, { freeMinutes: 10, perMinuteMinor: 0, capMinor: 150000 }, { freeMinutes: 10, perMinuteMinor: "5000", capMinor: 150000 }]) {
    assert.throws(() => snapshotWaitingTerms({ waiting }));
  }
});
test("a 50m dropoff, stale GPS and low precision cannot pass verification", () => {
  const now = new Date(); const target = { latitude: 4.8, longitude: 7 };
  assert.throws(() => validateTelemetry(target, { ...target, latitude: 4.80045, accuracyMeters: 5, recordedAt: now }, 20, 20, now));
  assert.throws(() => validateTelemetry(target, { ...target, accuracyMeters: 50, recordedAt: now }, 20, 20, now));
  assert.throws(() => validateTelemetry(target, { ...target, accuracyMeters: 5, recordedAt: new Date(+now - 31000) }, 20, 20, now));
  assert.equal(validateTelemetry(target, { ...target, accuracyMeters: 5, recordedAt: now }, 20, 20, now), 0);
});
test("independent PINs are hashed, encrypted and authenticated", () => {
  const secret = "unit-test-key-not-used-for-any-real-trip";
  const result = createPins(secret); const pins = openPins(result.pinEnvelope, secret);
  assert.notEqual(pins.pickup, pins.dropoff);
  assert.ok(matchesPin(pins.pickup, result.riderPinHash));
  assert.ok(!matchesPin(pins.pickup, result.dropoffPinHash));
  assert.ok(!result.riderPinHash.includes(pins.pickup));
  assert.throws(() => openPins(result.pinEnvelope, "a-different-key-with-at-least-32-characters"));
  assert.throws(() => createPins("short"));
});
test("pilot rates cannot be mistaken for launch approval", () => {
  assert.throws(() => assertLivePolicy(TEST_POLICY));
  for (const rideClass of ["GO", "COMFORT", "XL", "PREMIUM"] as const) {
    const price = priceWithPolicy({ rideClass, distanceMeters: 5000, durationSeconds: 900, fuelIndexBps: 15000 }, TEST_POLICY);
    assert.equal(price.fuelAdjustmentMinor, 0n);
    assert.equal(price.platformFeeMinor + price.driverEarningsMinor, price.totalMinor);
  }
});
