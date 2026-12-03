import assert from 'node:assert/strict';
import test from 'node:test';
import { currentDriverDocumentsWhere, driverCanGoOnline } from './driver-compliance.js';

const now = new Date('2026-11-12T12:00:00Z');
const future = new Date('2026-11-13T12:00:00Z');
const vehicle = { rideClass: 'GO', capacity: 4, insuranceDueAt: future, inspectionDueAt: future };

function store(driverCount: number, vehicles: object[]) {
  return {
    driveDriverProfile: { count: async (args: unknown) => {
      assert.deepEqual(args, {
        where: { id: 'driver', approvalStatus: 'APPROVED', AND: currentDriverDocumentsWhere(now) },
      });
      return driverCount;
    } },
    driveVehicle: { findMany: async (args: unknown) => {
      assert.deepEqual(args, {
        where: { driverProfileId: 'driver', active: true, status: 'APPROVED' },
      });
      return vehicles;
    } },
  } as unknown as Parameters<typeof driverCanGoOnline>[0];
}

test('online eligibility requires a driver with approved, current documents', async () => {
  assert.equal(await driverCanGoOnline(store(0, [vehicle]), 'driver', now), false);
});

test('online eligibility requires an eligible active vehicle', async () => {
  assert.equal(await driverCanGoOnline(store(1, []), 'driver', now), false);
  assert.equal(await driverCanGoOnline(store(1, [{ ...vehicle, capacity: 3 }]), 'driver', now), false);
  assert.equal(await driverCanGoOnline(store(1, [{ ...vehicle, insuranceDueAt: now }]), 'driver', now), false);
  assert.equal(await driverCanGoOnline(store(1, [{ ...vehicle, inspectionDueAt: now }]), 'driver', now), false);
  assert.equal(await driverCanGoOnline(store(1, [{ ...vehicle, rideClass: 'COMFORT' }]), 'driver', now), false);
});

test('an approved driver with current documents and an eligible vehicle can choose to go online', async () => {
  assert.equal(await driverCanGoOnline(store(1, [vehicle]), 'driver', now), true);
});
