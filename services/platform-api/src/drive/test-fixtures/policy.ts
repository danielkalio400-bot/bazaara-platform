import type {DrivePolicyConfig} from '../policy.js';
export const TEST_POLICY: DrivePolicyConfig = {
  enabledClasses: ["GO", "COMFORT", "XL", "PREMIUM"],
  pricing: { GO: { base: 120000, perKm: 55000, perMinute: 4000 }, COMFORT: { base: 180000, perKm: 75000, perMinute: 5500 }, XL: { base: 260000, perKm: 105000, perMinute: 7500 }, PREMIUM: { base: 400000, perKm: 150000, perMinute: 10000 } },
  fareCaptureTiming: "BOOKING",
  pickupRadiusMeters: 75, pickupAccuracyMeters: 35, dropoffAccuracyMeters: 20,
  waitingRounding: "STARTED_MINUTE", fuelWeightBps: 0, fuelMaxAdjustmentBps: 0,
  fuelMaxAgeDays: 7, driverPenaltyRecoveryAllowed: false, launchApproved: false,
  eligibilityAndInsuranceApproved: false, retentionAndResidencyApproved: false,
  licensingAndTermsApproved: false, penaltyDistributionApproved: false, cancellationExceptionsApproved: false,
};
