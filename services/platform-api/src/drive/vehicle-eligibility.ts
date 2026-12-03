import { minimumVehicleModelYear, vehicleModelYearIssue } from '@bazaara/contracts';
import {AppError} from '../errors.js';

export function assertDeclaredVehicleYear(rideClass: string, year: unknown) {
  const issue = vehicleModelYearIssue(rideClass, year);
  if (issue) throw new AppError('BAD_REQUEST', issue, 400);
}

export function vehicleModelYearWhere(rideClass: string) {
  const minimum = minimumVehicleModelYear(rideClass);
  return minimum === null ? {} : {
    modelYear: { gte: minimum, lte: new Date().getFullYear() + 1 },
    modelYearVerifiedAt: { not: null },
  };
}
