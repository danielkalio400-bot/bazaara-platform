import { z } from "zod";
import { db, Prisma } from "@bazaara/db";
import { env } from "../config.js";
import { AppError } from "../errors.js";
import { CLASSES, type RideClass, PLATFORM_BPS, basisPoints, minorNumber } from "./domain.js";

const tariff = z.object({ base: z.number().int().min(100).max(10000000), perKm: z.number().int().min(0).max(10000000), perMinute: z.number().int().min(0).max(1000000) });
export const drivePolicySchema = z.object({
  enabledClasses: z.array(z.enum(CLASSES)).min(1).max(5),
  pricing: z.object({ GO: tariff, COMFORT: tariff, XL: tariff, PREMIUM: tariff, TRAVELLERS: tariff.optional() }),
  pickupRadiusMeters: z.number().int().min(20).max(300),
  pickupAccuracyMeters: z.number().int().min(1).max(100),
  dropoffAccuracyMeters: z.number().int().min(1).max(20),
  fareCaptureTiming: z.enum(["BOOKING", "DRIVER_ACCEPTANCE"]).default("BOOKING"),
  waitingTerms: z.object({
    freeMinutes: z.number().int().min(0).max(1440),
    perMinuteMinor: z.number().int().min(1).max(1000000),
    capMinor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  }).strict().optional(),
  riderNoShowChargeBps: z.union([z.literal(0), z.literal(2000), z.literal(3000)]).optional(),
  waitingRounding: z.enum(["STARTED_MINUTE", "COMPLETED_MINUTE"]),
  fuelWeightBps: z.number().int().min(0).max(10000),
  fuelMaxAdjustmentBps: z.number().int().min(0).max(3000),
  fuelMaxAgeDays: z.number().int().min(1).max(30),
  driverPenaltyRecoveryAllowed: z.boolean(),
  launchApproved: z.boolean(),
  // Required to confirm the open product-policy questions before real-money mode.
  eligibilityAndInsuranceApproved: z.boolean(),
  retentionAndResidencyApproved: z.boolean(),
  licensingAndTermsApproved: z.boolean(),
  penaltyDistributionApproved: z.boolean(),
  cancellationExceptionsApproved: z.boolean(),
});
export type DrivePolicyConfig = z.infer<typeof drivePolicySchema>;
export function hasGovernedFareTerms(config: DrivePolicyConfig) {
  return config.fareCaptureTiming === "DRIVER_ACCEPTANCE" || config.waitingTerms !== undefined || config.riderNoShowChargeBps !== undefined;
}
export function assertLivePolicy(config: DrivePolicyConfig) {
  if (!config.launchApproved || !config.eligibilityAndInsuranceApproved || !config.retentionAndResidencyApproved || !config.licensingAndTermsApproved || !config.penaltyDistributionApproved || !config.cancellationExceptionsApproved)
    throw new AppError("CONFIGURATION_REQUIRED", "Drive live bookings require approved eligibility, safety, residency, licensing, terms, penalty distribution and cancellation policies", 503);
}
export async function approvedRegionalPolicy() {
  const row = await db.drivePolicy.findFirst({ where: { region: env.REGION, status: "APPROVED", effectiveFrom: { lte: new Date() } }, orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }] });
  if(!row)throw new AppError("CONFIGURATION_REQUIRED","An approved Drive fare and safety policy is required",503);
  const config=drivePolicySchema.parse(row.config);assertLivePolicy(config);return{id:row.id,config,pilot:false};
}
export async function currentPolicy() {
  if(!env.DRIVE_LIVE_ENABLED)throw new AppError("CONFIGURATION_REQUIRED","Ride booking has not been enabled in this market.",503);
  return approvedRegionalPolicy();
}
export function snapshotPolicy(snapshot: unknown): DrivePolicyConfig {
  const value = snapshot && typeof snapshot === "object" ? snapshot as Record<string, unknown> : {};
  const parsed = drivePolicySchema.safeParse(value.policy);
  if (!parsed.success) throw new AppError("CONFLICT", "This legacy quote has no Drive 2.0 policy. Request a new quote or contact Operations.", 409);
  return parsed.data;
}
export function priceWithPolicy(input: { rideClass: RideClass; distanceMeters: number; durationSeconds: number; fuelIndexBps: number }, policy: DrivePolicyConfig) {
  if (!policy.enabledClasses.includes(input.rideClass)) throw new AppError("CONFLICT", "This ride category is not enabled in your region", 409);
  const cfg = policy.pricing[input.rideClass];
  if(!cfg)throw new AppError("CONFIGURATION_REQUIRED","Operations must approve a Travellers tariff before bookings can be offered.",503);
  const baseFareMinor = BigInt(cfg.base);
  const distanceFareMinor = BigInt(Math.round(input.distanceMeters / 1000 * cfg.perKm));
  const timeFareMinor = BigInt(Math.round(input.durationSeconds / 60 * cfg.perMinute));
  const subtotalMinor = baseFareMinor + distanceFareMinor + timeFareMinor;
  const adjustmentBps = Math.max(-policy.fuelMaxAdjustmentBps, Math.min(policy.fuelMaxAdjustmentBps, Math.round((input.fuelIndexBps - 10000) * policy.fuelWeightBps / 10000)));
  const fuelAdjustmentMinor = BigInt(Math.round(minorNumber(subtotalMinor) * adjustmentBps / 10000));
  const totalMinor = subtotalMinor + fuelAdjustmentMinor > baseFareMinor ? subtotalMinor + fuelAdjustmentMinor : baseFareMinor;
  const platformFeeMinor = basisPoints(totalMinor, PLATFORM_BPS);
  return { baseFareMinor, distanceFareMinor, timeFareMinor, subtotalMinor, fuelAdjustmentMinor, demandAdjustmentMinor: 0n, tollsMinor: 0n, feesMinor: 0n, discountsMinor: 0n, surgeBps: 10000, fuelIndexBps: input.fuelIndexBps, platformFeeBps: PLATFORM_BPS, platformFeeMinor, driverEarningsMinor: totalMinor - platformFeeMinor, totalMinor };
}
export function jsonValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value, (_, item) => typeof item === "bigint" ? minorNumber(item) : item));
}
