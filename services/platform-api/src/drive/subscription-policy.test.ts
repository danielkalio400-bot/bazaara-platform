import test from 'node:test';
import assert from 'node:assert/strict';
import { commissionRate, driverPlanCatalogue, splitEntitlement } from './program-policy.js';

test('Standard applies at legacy expiry and paid proposals cannot be purchased', () => {
  const expires = new Date('2026-12-31T00:00:00Z');
  const legacy = {startsAt: new Date('2026-12-01T00:00:00Z'), endsAt: expires};
  assert.equal(commissionRate(legacy, new Date(+expires - 1)), 0);
  assert.equal(commissionRate(legacy, expires), 2500);
  assert.equal(driverPlanCatalogue.purchaseEnabled, false);
  assert.equal(driverPlanCatalogue.proposals[1].pricesMinor.Yearly, 120000000);
});

test('new Standard commission and historical 15% rides settle using their own snapshots', () => {
  assert.deepEqual(splitEntitlement(500000n, 2500), {commission:125000n,driver:375000n});
  assert.deepEqual(splitEntitlement(500000n, 1500), {commission:75000n,driver:425000n});
});
