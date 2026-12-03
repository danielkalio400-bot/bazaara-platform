import type { Prisma } from '@bazaara/db';
import { categoryPassengers, vehicleModelYearEligible } from '@bazaara/contracts';

type ComplianceStore = Pick<Prisma.TransactionClient, 'driveDriverProfile' | 'driveVehicle'>;

export async function driverCanGoOnline(store: ComplianceStore, profileId: string, now: Date) {
  const [currentDriver, vehicles] = await Promise.all([
    store.driveDriverProfile.count({
      where: { id: profileId, approvalStatus: 'APPROVED', AND: currentDriverDocumentsWhere(now) },
    }),
    store.driveVehicle.findMany({
      where: { driverProfileId: profileId, active: true, status: 'APPROVED' },
    }),
  ]);
  return currentDriver > 0 && vehicles.some(vehicle =>
    vehicle.capacity >= categoryPassengers(vehicle.rideClass) &&
    vehicleModelYearEligible(vehicle) &&
    (!vehicle.insuranceDueAt || vehicle.insuranceDueAt > now) &&
    (!vehicle.inspectionDueAt || vehicle.inspectionDueAt > now)
  );
}

const requiredDocuments = ['DRIVER_LICENCE', 'VEHICLE_INSURANCE', 'VEHICLE_INSPECTION'];

export function currentDriverDocumentsWhere(now: Date): Prisma.DriveDriverProfileWhereInput[] {
  const verified = (type: string) => ({ documents: { some: { type, status: 'APPROVED', expiresAt: { gt: now } } } });
  return [
    ...requiredDocuments.map(verified),
    { OR: [{ documents: { none: { type: 'VEHICLE_REGISTRATION' } } }, verified('VEHICLE_REGISTRATION')] },
  ];
}
