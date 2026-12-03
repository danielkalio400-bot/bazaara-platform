import {dutyEligibleUsers} from './duty-service.js';
import type { DriveDriverPayoutContract } from "@bazaara/contracts";
import { db, Prisma } from "@bazaara/db";
import { postJournal } from "@bazaara/ledger";
import {queueNotificationTx} from "../notifications/service.js";
import { env } from "../config.js";
import { AppError } from "../errors.js";
import { driveTransaction } from "./transactions.js";
import { currentPolicy } from "./policy.js";
import { BAZAARA_PASSENGER_SEATS, TERMINAL } from "./domain.js";
import {vehicleModelYearWhere} from "./vehicle-eligibility.js";
import {categoryPassengers} from "@bazaara/contracts";
import {areaAvailability, readServiceAreas} from "./service-areas.js";
import {currentDriverDocumentsWhere} from "./driver-compliance.js";
import { calculateFuelAdjustmentMinor, fuelPublicationStatus, DRIVE_FUEL_WEIGHT_BPS, DRIVE_MAX_FUEL_ADJUSTMENT_BPS, DRIVE_FUEL_MAX_AGE_DAYS } from "./fuel-policy.js";

export const DRIVE_PLATFORM_FEE_BPS = 1500;
export const DRIVE_DRIVER_CANCEL_FEE_BPS = 2000;
export const DRIVE_DROPOFF_VIOLATION_FEE_BPS = 0;
export const DRIVE_DEFAULT_DROPOFF_GEOFENCE_METERS = 20;
export const DRIVE_CALL_UNLOCK_METERS = 1000;
export const DRIVE_CALL_UNLOCK_ETA_SECONDS = 180;
export const DRIVE_OFFER_TTL_SECONDS = 20;
export const DRIVE_DEFAULT_MAX_PICKUP_DISTANCE_METERS = 5000;
export const DRIVE_DEFAULT_MAX_PICKUP_ETA_SECONDS = 600;
export const DRIVE_INITIAL_SEARCH_RADIUS_METERS = 2000;
export const DRIVE_PRICING_RULE_VERSION = "drive-2.0-2026-10-21";

export type GeoPoint = { latitude: number; longitude: number };
export type DrivePriceInput = {
  rideClass: "GO" | "COMFORT" | "XL" | "PREMIUM" | "TRAVELLERS";
  distanceMeters: number;
  durationSeconds: number;
  fuelIndexBps: number;
  surgeBps?: number;
  tollsMinor?: number;
  feesMinor?: number;
  discountsMinor?: number;
};

const CLASS_PRICING = {
  GO: { base: 120_000, perKm: 55_000, perMinute: 4_000 },
  COMFORT: { base: 180_000, perKm: 75_000, perMinute: 5_500 },
  XL: { base: 260_000, perKm: 105_000, perMinute: 7_500 },
  PREMIUM: { base: 400_000, perKm: 150_000, perMinute: 10_000 },
} as const;

export function safeMinor(value: bigint): number {
  const n = Number(value);
  if (!Number.isSafeInteger(n)) throw new Error("Monetary value exceeds transport range");
  return n;
}
export function clampInt(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}
export function haversineMeters(a: GeoPoint, b: GeoPoint): number {
  const r = 6_371_000;
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLon = ((b.longitude - a.longitude) * Math.PI) / 180;
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * r * Math.asin(Math.min(1, Math.sqrt(h))));
}
export function estimatePickupEtaSeconds(distanceMeters: number): number {
  return Math.max(60, Math.round(distanceMeters / 6.1) + 45);
}

export function calculateDrivePrice(input: DrivePriceInput) {
  if(input.rideClass==="TRAVELLERS")throw new AppError("CONFIGURATION_REQUIRED","Use an approved Travellers policy quote.",503);
  const cfg = CLASS_PRICING[input.rideClass];
  const baseFareMinor = cfg.base;
  const distanceFareMinor = Math.round((input.distanceMeters / 1000) * cfg.perKm);
  const timeFareMinor = Math.round((input.durationSeconds / 60) * cfg.perMinute);
  const subtotalMinor = baseFareMinor + distanceFareMinor + timeFareMinor;
  const fuelIndexBps = clampInt(input.fuelIndexBps, 5000, 30000);
  const surgeBps = clampInt(input.surgeBps ?? 10000, 8000, 30000);
  // Only the fuel-exposed portion changes, capped under BAZAARA pricing policy.
  // Confirmed quotes are snapshots and never change retroactively.
  const fuelAdjustmentMinor = calculateFuelAdjustmentMinor(subtotalMinor, fuelIndexBps);
  const demandAdjustmentMinor = Math.round((subtotalMinor * (surgeBps - 10000)) / 10000);
  const tollsMinor = Math.max(0, Math.round(input.tollsMinor ?? 0));
  const feesMinor = Math.max(0, Math.round(input.feesMinor ?? 0));
  const discountsMinor = Math.max(0, Math.round(input.discountsMinor ?? 0));
  const totalMinor = Math.max(baseFareMinor, subtotalMinor + fuelAdjustmentMinor + demandAdjustmentMinor + tollsMinor + feesMinor - discountsMinor);
  const platformFeeMinor = Math.round((totalMinor * DRIVE_PLATFORM_FEE_BPS) / 10000);
  const driverEarningsMinor = Math.max(0, totalMinor - platformFeeMinor);
  return {
    baseFareMinor: BigInt(baseFareMinor), distanceFareMinor: BigInt(distanceFareMinor), timeFareMinor: BigInt(timeFareMinor), subtotalMinor: BigInt(subtotalMinor),
    fuelAdjustmentMinor: BigInt(fuelAdjustmentMinor), demandAdjustmentMinor: BigInt(demandAdjustmentMinor), tollsMinor: BigInt(tollsMinor), feesMinor: BigInt(feesMinor), discountsMinor: BigInt(discountsMinor),
    surgeBps, fuelIndexBps, platformFeeBps: DRIVE_PLATFORM_FEE_BPS, platformFeeMinor: BigInt(platformFeeMinor), driverEarningsMinor: BigInt(driverEarningsMinor), totalMinor: BigInt(totalMinor),
  };
}

export async function currentDriveRules() {
  const [fuel, regional] = await Promise.all([
    db.driveFuelPrice.findFirst({ where: { region: env.REGION, fuelType: "PMS", status: "ACTIVE", effectiveFrom: { lte: new Date() } }, orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }] }).catch(() => null),
    db.regionalConfig.findUnique({ where: { region_vertical: { region: env.REGION, vertical: "drive" } } }).catch(() => null),
  ]);
  const rules = regional?.rules as { surgeBps?: unknown; maxPickupDistanceMeters?: unknown; maxPickupEtaSeconds?: unknown; dropoffGeofenceMeters?: unknown; callUnlockMeters?: unknown; callUnlockEtaSeconds?: unknown } | null;
  const policy = await currentPolicy();
  const fuelStatus = fuelPublicationStatus(fuel, new Date(), policy.config.fuelMaxAgeDays);
  const verifiedFuel = fuelStatus === "CURRENT" ? fuel : null;
  const evidence = fuel?.metadata && typeof fuel.metadata === "object" ? fuel.metadata as Record<string, unknown> : {};
  return {
    fuelStatus,
    fuelSource: verifiedFuel?.source ?? null,
    fuelEvidenceUrl: verifiedFuel && typeof evidence.evidenceUrl === "string" ? evidence.evidenceUrl : null,
    fuelEffectiveFrom: verifiedFuel?.effectiveFrom.toISOString() ?? null,
    fuelWeightBps: policy.config.fuelWeightBps,
    fuelMaxAdjustmentBps: policy.config.fuelMaxAdjustmentBps,
    fuelMaxAgeDays: policy.config.fuelMaxAgeDays,
    fuelIndexBps: verifiedFuel?.indexBps ?? 10000,
    fuelPricePerLitreMinor: verifiedFuel?.priceMinorPerLitre ?? null,
    fuelReferencePricePerLitreMinor: verifiedFuel?.referencePriceMinorPerLitre ?? null,
    surgeBps: typeof rules?.surgeBps === "number" ? clampInt(rules.surgeBps, 8000, 30000) : 10000,
    maxPickupDistanceMeters: typeof rules?.maxPickupDistanceMeters === "number" ? clampInt(rules.maxPickupDistanceMeters, 1000, 30000) : DRIVE_DEFAULT_MAX_PICKUP_DISTANCE_METERS,
    maxPickupEtaSeconds: typeof rules?.maxPickupEtaSeconds === "number" ? clampInt(rules.maxPickupEtaSeconds, 120, 3600) : DRIVE_DEFAULT_MAX_PICKUP_ETA_SECONDS,
    dropoffGeofenceMeters: DRIVE_DEFAULT_DROPOFF_GEOFENCE_METERS,
    callUnlockMeters: typeof rules?.callUnlockMeters === "number" ? clampInt(rules.callUnlockMeters, 100, 5000) : DRIVE_CALL_UNLOCK_METERS,
    callUnlockEtaSeconds: typeof rules?.callUnlockEtaSeconds === "number" ? clampInt(rules.callUnlockEtaSeconds, 30, 900) : DRIVE_CALL_UNLOCK_ETA_SECONDS,
  };
}

async function ensureWalletAccount(tx: Prisma.TransactionClient, ownerKey: string, currency: string, userId?: string) {
  let wallet = await tx.wallet.findUnique({ where: { ownerKey_currency: { ownerKey, currency } } });
  if (!wallet) wallet = await tx.wallet.create({ data: { ownerKey, currency, userId } });
  let account = await tx.ledgerAccount.findFirst({ where: { walletId: wallet.id, currency, kind: "WALLET_LIABILITY" } });
  if (!account) account = await tx.ledgerAccount.create({ data: { walletId: wallet.id, code: `wallet:${wallet.id}:${currency}`, currency, kind: "WALLET_LIABILITY" } });
  return { wallet, account };
}
async function accountBalanceMinor(tx: Prisma.TransactionClient, accountId: string): Promise<bigint> {
  const grouped = await tx.ledgerEntry.groupBy({ by: ["direction"], where: { accountId }, _sum: { amountMinor: true } });
  let credit = 0n, debit = 0n;
  for (const row of grouped) row.direction === "CREDIT" ? credit = row._sum.amountMinor ?? 0n : debit = row._sum.amountMinor ?? 0n;
  return credit - debit;
}

export { reserveRideFare, releaseRideFare, settleRideFare } from "./finance.js";
export async function securePlatformCharge() { throw new AppError("CONFLICT", "Drive commission may be posted only after verified completion", 409); }
export async function applyDriverPenalty() { throw new AppError("CONFLICT", "Use the reviewed Drive 2.0 penalty workflow", 409); }
export async function applyDriverWalletEntry(tx: Prisma.TransactionClient, input: { driverUserId: string; rideId?: string; type: string; amountMinor: bigint; metadata?: Prisma.InputJsonValue }) {
  const profile = await tx.driveDriverProfile.findUniqueOrThrow({ where: { userId: input.driverUserId } });
  const next = profile.walletBalanceMinor + input.amountMinor;
  if (next < 0n) throw new AppError("CONFLICT", "Drive earnings cannot be overdrawn", 409);
  await tx.driveDriverProfile.update({ where: { userId: input.driverUserId }, data: { walletBalanceMinor: next } });
  await tx.driveDriverLedgerEntry.create({ data: { ...input, balanceAfterMinor: next } });
  return next;
}

function payoutContract(row: any): DriveDriverPayoutContract {
  return {
    id: row.id,
    driverUserId: row.driverUserId,
    amountMinor: safeMinor(row.amountMinor),
    currency: row.currency,
    status: row.status,
    destinationWalletId: row.destinationWalletId ?? null,
    ledgerTransactionId: row.ledgerTransactionId ?? null,
    initiatedByUserId: row.initiatedByUserId ?? null,
    createdAt: row.createdAt.toISOString(),
    completedAt: row.completedAt?.toISOString() ?? null,
  };
}

export async function getDriverWalletReconciliation(driverUserId: string, currency = env.CURRENCY) {
  return driveTransaction(async (tx) => {
    const profile = await tx.driveDriverProfile.findUnique({ where: { userId: driverUserId } });
    if (!profile) throw new AppError("NOT_FOUND", "Driver profile not found", 404);
    const drive = await ensureWalletAccount(tx, `drive-driver:${driverUserId}`, currency, driverUserId);
    const pay = await ensureWalletAccount(tx, `user:${driverUserId}`, currency, driverUserId);
    const [driveLedgerBalance, payWalletBalance] = await Promise.all([
      accountBalanceMinor(tx, drive.account.id),
      accountBalanceMinor(tx, pay.account.id),
    ]);
    const reconciled = driveLedgerBalance === profile.walletBalanceMinor;
    const payoutAvailable = reconciled && drive.wallet.status === "ACTIVE" && pay.wallet.status === "ACTIVE" && profile.walletBalanceMinor > 0n && profile.platformDebtMinor === 0n
      ? profile.walletBalanceMinor
      : 0n;
    return {
      currency,
      driveWalletId: drive.wallet.id,
      driveLedgerAccountId: drive.account.id,
      destinationWalletId: pay.wallet.id,
      driveLedgerBalanceMinor: driveLedgerBalance,
      profileBalanceMinor: profile.walletBalanceMinor,
      payWalletBalanceMinor: payWalletBalance,
      platformDebtMinor: profile.platformDebtMinor,
      payoutAvailableMinor: payoutAvailable,
      reconciled,
      deltaMinor: profile.walletBalanceMinor - driveLedgerBalance,
    };
  });
}

export async function listDriverPayouts(driverUserId: string, take = 50) {
  const rows = await db.driveDriverPayout.findMany({
    where: { driverUserId },
    orderBy: { createdAt: "desc" },
    take: Math.max(1, Math.min(200, take)),
  });
  return rows.map(payoutContract);
}

export async function moveDriverEarningsToWallet(input: {
  driverUserId: string; amountMinor?: number; idempotencyKey: string; initiatedByUserId?: string;
}) {
  const key = input.idempotencyKey.trim();
  if (key.length < 8 || key.length > 160) throw new AppError("BAD_REQUEST", "Idempotency-Key must contain 8 to 160 characters", 400);
  if (input.amountMinor != null && (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0)) throw new AppError("BAD_REQUEST", "Payout amount must be a positive safe integer", 400);
  const requestedAmountMinor = input.amountMinor == null ? null : String(input.amountMinor);
  return driveTransaction(async tx => {
    const existing = await tx.driveDriverPayout.findUnique({ where: { driverUserId_idempotencyKey: { driverUserId: input.driverUserId, idempotencyKey: key } } });
    if (existing) {
      const metadata = existing.metadata && typeof existing.metadata === "object" && !Array.isArray(existing.metadata) ? existing.metadata as Record<string, unknown> : {};
      const different = Object.prototype.hasOwnProperty.call(metadata, "requestedAmountMinor") ? metadata.requestedAmountMinor !== requestedAmountMinor : input.amountMinor != null && existing.amountMinor !== BigInt(input.amountMinor);
      if (different) throw new AppError("IDEMPOTENCY_CONFLICT", "Payout key was already used with a different amount", 409);
      return { payout: payoutContract(existing), replayed: true };
    }
    const profile = await tx.driveDriverProfile.findUnique({ where: { userId: input.driverUserId } });
    if (!profile) throw new AppError("NOT_FOUND", "Driver profile not found", 404);
    const currency = env.CURRENCY;
    const drive = await ensureWalletAccount(tx, `drive-driver:${input.driverUserId}`, currency, input.driverUserId);
    const pay = await ensureWalletAccount(tx, `user:${input.driverUserId}`, currency, input.driverUserId);
    if (drive.wallet.status !== "ACTIVE" || pay.wallet.status !== "ACTIVE") throw new AppError("CONFLICT", "Both Drive earnings and destination Wallet must be active", 409);
    const ledgerBalance = await accountBalanceMinor(tx, drive.account.id);
    if (ledgerBalance !== profile.walletBalanceMinor) throw new AppError("CONFLICT", "Drive earnings require Finance Operations reconciliation before payout", 409);
    if (profile.platformDebtMinor > 0n || profile.walletBalanceMinor <= 0n) throw new AppError("CONFLICT", "No Drive earnings are currently available for payout", 409);
    const amount = input.amountMinor == null ? profile.walletBalanceMinor : BigInt(input.amountMinor);
    if (amount > profile.walletBalanceMinor) throw new AppError("CONFLICT", "Payout exceeds available Drive earnings", 409);
    const pending = await tx.driveDriverPayout.create({ data: {
      driverUserId: input.driverUserId, amountMinor: amount, currency, status: "PENDING", sourceLedgerAccountId: drive.account.id, destinationWalletId: pay.wallet.id, idempotencyKey: key,
      initiatedByUserId: input.initiatedByUserId ?? input.driverUserId,
      metadata: { channel: input.initiatedByUserId && input.initiatedByUserId !== input.driverUserId ? "OPERATIONS" : "DRIVER", requestedAmountMinor },
    } });
    const journal = await postJournal(tx, { reference: `drive-driver-payout:${pending.id}`, kind: "DRIVE_DRIVER_PAYOUT_TO_WALLET", currency,
      description: "Move settled Drive earnings to BAZAARA Wallet",
      lines: [{ accountId: drive.account.id, direction: "DEBIT", amountMinor: amount }, { accountId: pay.account.id, direction: "CREDIT", amountMinor: amount }],
    });
    await applyDriverWalletEntry(tx, { driverUserId: input.driverUserId, type: "PAYOUT_TO_BAZAARA_WALLET", amountMinor: -amount, metadata: { payoutId: pending.id, destinationWalletId: pay.wallet.id, ledgerTransactionId: journal.id } });
    const completed = await tx.driveDriverPayout.update({ where: { id: pending.id }, data: { status: "COMPLETED", ledgerTransactionId: journal.id, completedAt: new Date() } });
    return { payout: payoutContract(completed), replayed: false };
  });
}

export async function getDriveFinanceSnapshot(currency = env.CURRENCY) {
  const [profiles, driveWallets, held, settled, payouts, completedPayouts] = await Promise.all([
    db.driveDriverProfile.findMany({ select: { userId: true, walletBalanceMinor: true, platformDebtMinor: true, approvalStatus: true }, take: 500 }),
    db.wallet.findMany({ where: { ownerKey: { startsWith: "drive-driver:" }, currency }, include: { ledgerAccounts: { where: { kind: "WALLET_LIABILITY", currency }, take: 1 } }, take: 500 }),
    db.driveFareHold.aggregate({ where: { status: "HELD", currency }, _sum: { amountMinor: true }, _count: { _all: true } }),
    db.driveFareHold.aggregate({ where: { status: "SETTLED", currency }, _sum: { amountMinor: true }, _count: { _all: true } }),
    db.driveDriverPayout.findMany({ orderBy: { createdAt: "desc" }, take: 100 }),
    db.driveDriverPayout.aggregate({ where: { status: "COMPLETED", currency }, _sum: { amountMinor: true }, _count: { _all: true } }),
  ]);
  const accountByDriver = new Map<string, string>();
  for (const wallet of driveWallets) {
    const driverUserId = wallet.ownerKey.startsWith("drive-driver:") ? wallet.ownerKey.slice("drive-driver:".length) : "";
    const account = wallet.ledgerAccounts[0];
    if (driverUserId && account) accountByDriver.set(driverUserId, account.id);
  }
  const accountIds = [...accountByDriver.values()];
  const grouped = accountIds.length ? await db.ledgerEntry.groupBy({
    by: ["accountId", "direction"],
    where: { accountId: { in: accountIds } },
    _sum: { amountMinor: true },
  }) : [];
  const balances = new Map<string, bigint>();
  for (const row of grouped) {
    const current = balances.get(row.accountId) ?? 0n;
    const value = row._sum.amountMinor ?? 0n;
    balances.set(row.accountId, row.direction === "CREDIT" ? current + value : current - value);
  }
  const issues = profiles.flatMap((profile) => {
    const accountId = accountByDriver.get(profile.userId);
    const ledgerBalance = accountId ? balances.get(accountId) ?? 0n : 0n;
    const delta = profile.walletBalanceMinor - ledgerBalance;
    return delta === 0n ? [] : [{
      driverUserId: profile.userId,
      profileBalanceMinor: safeMinor(profile.walletBalanceMinor),
      ledgerBalanceMinor: safeMinor(ledgerBalance),
      deltaMinor: safeMinor(delta),
      approvalStatus: profile.approvalStatus,
    }];
  });
  const drivers = profiles.map((profile) => {
    const accountId = accountByDriver.get(profile.userId);
    const ledgerBalance = accountId ? balances.get(accountId) ?? 0n : 0n;
    const reconciled = ledgerBalance === profile.walletBalanceMinor;
    const payoutAvailable = reconciled && profile.walletBalanceMinor > 0n && profile.platformDebtMinor === 0n ? profile.walletBalanceMinor : 0n;
    return {
      driverUserId: profile.userId,
      approvalStatus: profile.approvalStatus,
      profileBalanceMinor: safeMinor(profile.walletBalanceMinor),
      ledgerBalanceMinor: safeMinor(ledgerBalance),
      platformDebtMinor: safeMinor(profile.platformDebtMinor),
      payoutAvailableMinor: safeMinor(payoutAvailable),
      reconciled,
    };
  }).filter((row) => row.profileBalanceMinor !== 0 || row.platformDebtMinor !== 0 || !row.reconciled)
    .sort((a, b) => b.payoutAvailableMinor - a.payoutAvailableMinor || b.platformDebtMinor - a.platformDebtMinor)
    .slice(0, 100);
  const outstanding = profiles.reduce((sum, profile) => sum + (profile.walletBalanceMinor > 0n ? profile.walletBalanceMinor : 0n), 0n);
  const debt = profiles.reduce((sum, profile) => sum + profile.platformDebtMinor, 0n);
  return {
    currency,
    driverOutstandingMinor: safeMinor(outstanding),
    platformDebtMinor: safeMinor(debt),
    heldRiderFareMinor: safeMinor(held._sum.amountMinor ?? 0n),
    heldRiderFareCount: held._count._all,
    settledRiderFareMinor: safeMinor(settled._sum.amountMinor ?? 0n),
    settledRideCount: settled._count._all,
    paidToWalletMinor: safeMinor(completedPayouts._sum.amountMinor ?? 0n),
    completedPayoutCount: completedPayouts._count._all,
    reconciliationIssueCount: issues.length,
    reconciliationIssues: issues.slice(0, 50),
    drivers,
    payouts: payouts.map(payoutContract),
  };
}

export function pickupPointFromJson(value: unknown): GeoPoint | null {
  if (!value || typeof value !== "object") return null;
  const x = value as { latitude?: unknown; longitude?: unknown };
  return typeof x.latitude === "number" && typeof x.longitude === "number" ? { latitude: x.latitude, longitude: x.longitude } : null;
}

export function matchesDriverDestination(mode: unknown, driver: GeoPoint, pickup: GeoPoint, dropoff: GeoPoint | null, now: Date) {
  const destination = pickupPointFromJson(mode);
  const expiry = (mode as { expiresAt?: unknown } | null)?.expiresAt;
  if (!destination || typeof expiry !== "string" || !(Date.parse(expiry) > +now)) return true;
  if (!dropoff) return false;
  const remaining = haversineMeters(dropoff, destination);
  return remaining < haversineMeters(driver, destination) && remaining < haversineMeters(pickup, destination);
}

export async function assignNearestDriver(rideId: string) {
  const rules = await currentDriveRules();
  return driveTransaction(async tx => {
    const now = new Date();
    const ride = await tx.driveRide.findUnique({ where: { id: rideId }, include: { quote: true, dispatchOffers: { select: { driverUserId: true } } } });
    if (!ride || !["MATCHING", "REQUESTED"].includes(ride.status) || ride.driverUserId || ride.quote.pricingRuleVersion !== DRIVE_PRICING_RULE_VERSION) return null;
    if (ride.scheduledFor && ride.scheduledFor.getTime() > now.getTime() + 20 * 60000) return null;
    if (await tx.driveDispatchOffer.count({ where: { rideId, status: "OFFERED", expiresAt: { gt: now } } })) return null;
    const pickup = pickupPointFromJson(ride.quote.pickup); if (!pickup) return null;
    const dropoff = pickupPointFromJson(ride.quote.dropoff);
    const areas = await readServiceAreas(tx, env.REGION);
    if (!areaAvailability(areas, env.REGION, pickup, ride.quote.rideClass, ride.scheduledFor ?? now).allowed) return null;
    const excluded = new Set(ride.dispatchOffers.map(o => o.driverUserId));
    const profiles = await tx.driveDriverProfile.findMany({ where: {
      userId:{not:ride.riderUserId}, approvalStatus: "APPROVED", availability: "ONLINE", currentLatitude: { not: null }, currentLongitude: { not: null },
      lastLocationAt: { gte: new Date(now.getTime() - 120000), lte: new Date(now.getTime() + 5000) }, serviceClasses: { has: ride.quote.rideClass },
      ...(env.DRIVE_LIVE_ENABLED ? { locationMocked: false } : {}),
      vehicles: { some: { active: true, status: "APPROVED", rideClass: ride.quote.rideClass, capacity: { gte: categoryPassengers(ride.quote.rideClass) }, ...vehicleModelYearWhere(ride.quote.rideClass), AND: [{ OR: [{ insuranceDueAt: null }, { insuranceDueAt: { gt: now } }] }, { OR: [{ inspectionDueAt: null }, { inspectionDueAt: { gt: now } }] }] } },
      AND: currentDriverDocumentsWhere(now),
    }, take: ride.riderPlusPriority ? 500 : 250 });
    const busy = await tx.driveRide.findMany({ where: { driverUserId: { in: profiles.map(p => p.userId) }, status: { notIn: TERMINAL } }, select: { driverUserId: true } });
    const busyIds = new Set(busy.map(r => r.driverUserId));
    const activeUsers = await tx.user.findMany({ where: { id: { in: profiles.map(p => p.userId) }, status: 'ACTIVE', deletedAt: null }, select: { id: true, region: true } });
    const availableUsers = new Set(activeUsers.filter(user => !user.region || user.region === env.REGION).map(user => user.id));
    const dutyUsers=await dutyEligibleUsers(tx,profiles.map(p=>p.userId),now);
    const candidates = profiles.filter(p => availableUsers.has(p.userId) && dutyUsers.has(p.userId) &&
      !excluded.has(p.userId) && !busyIds.has(p.userId) &&
      areaAvailability(areas, env.REGION, { latitude: p.currentLatitude!, longitude: p.currentLongitude! }, ride.quote.rideClass, ride.scheduledFor ?? now).allowed &&
      matchesDriverDestination(p.destinationMode, { latitude: p.currentLatitude!, longitude: p.currentLongitude! }, pickup, dropoff, now)).map(p => {
      const distance = haversineMeters(pickup, { latitude: p.currentLatitude!, longitude: p.currentLongitude! }), eta = estimatePickupEtaSeconds(distance);
      return { profile: p, distance, eta, maxDistance: Math.min(p.maxPickupDistanceMeters, rules.maxPickupDistanceMeters), maxEta: Math.min(p.maxPickupEtaSeconds, rules.maxPickupEtaSeconds) };
    }).filter(c => c.distance <= c.maxDistance && c.eta <= c.maxEta).sort((a, b) => a.eta - b.eta || a.distance - b.distance);
    const initial = clampInt(ride.searchRadiusMeters || DRIVE_INITIAL_SEARCH_RADIUS_METERS, 1000, rules.maxPickupDistanceMeters);
    const bands = [...new Set([initial, Math.min(rules.maxPickupDistanceMeters, Math.max(initial + 1500, 3500)), rules.maxPickupDistanceMeters])].sort((a, b) => a - b);
    let selected: (typeof candidates)[number] | undefined, radius = initial;
    for (const band of bands) { selected = candidates.find(c => c.distance <= band); if (selected) { radius = band; break; } }
    if (!selected) {
      await tx.driveRide.update({ where: { id: rideId }, data: { status: "MATCHING", matchingAttempt: { increment: 1 }, searchRadiusMeters: rules.maxPickupDistanceMeters } });
      const last = await tx.driveRideEvent.findFirst({ where: { rideId, type: { in: ["DISPATCH_OFFERED","DISPATCH_DECLINED","DISPATCH_OFFER_EXPIRED","DISPATCH_NO_DRIVER"] } }, orderBy: [{createdAt:"desc"},{id:"desc"}], select: { type: true } });
      if (last?.type !== "DISPATCH_NO_DRIVER")
        await tx.driveRideEvent.create({ data: { rideId, type: "DISPATCH_NO_DRIVER" } });
      return null;
    }
    await tx.driveRide.update({ where: { id: rideId }, data: { status: "MATCHING", matchingAttempt: { increment: 1 }, searchRadiusMeters: radius } });
    const offer = await tx.driveDispatchOffer.create({ data: { rideId, driverUserId: selected.profile.userId, pickupDistanceMeters: selected.distance, pickupEtaSeconds: selected.eta, searchRadiusMeters: radius, expiresAt: new Date(now.getTime() + DRIVE_OFFER_TTL_SECONDS * 1000) } });
    await tx.driveRideEvent.create({ data: { rideId, type: "DISPATCH_OFFERED", payload: { driverUserId: selected.profile.userId, pickupDistanceMeters: selected.distance, pickupEtaSeconds: selected.eta } } });
    await queueNotificationTx(tx,{userId:selected.profile.userId,category:"DRIVE_OFFERS",title:"New ride request",body:"Open Drive Driver to review the route and fare before the offer expires.",resourceType:"DriveRide",resourceId:rideId,channels:["IN_APP","PUSH"],mandatory:false});
    return offer;
  });
}
