import {splitEntitlement} from "./program-policy.js";
import type { DrivePricingQuote, DriveRide } from "@bazaara/db";
import type { DrivePricingQuoteContract, DriveRideContract, DriveRideClass, DriveRideStatus } from "@bazaara/contracts";
import { BAZAARA_PASSENGER_SEATS, CUSTOMER_CANCEL_BPS, minorNumber, snapshotWaitingTerms } from "./domain.js";

export function rideView(r: DriveRide): DriveRideContract & Record<string, unknown> {
  return {
    id: r.id, quoteId: r.quoteId, status: r.status as DriveRideStatus, driverUserId: r.driverUserId, tripPurpose:r.tripPurpose,
    paymentMode: r.paymentMode, fareFundingStatus: r.fareFundingStatus, fundedAmountMinor: minorNumber(r.fundedAmountMinor),
    platformFeeBps: r.platformFeeBps, platformChargeMinor: minorNumber(r.platformChargeMinor), driverEarningsMinor: minorNumber(r.driverEarningsMinor),
    scheduledFor: r.scheduledFor?.toISOString() ?? null, searchRadiusMeters: r.searchRadiusMeters, createdAt: r.createdAt.toISOString(),
    arrivedAt: r.arrivedAt?.toISOString() ?? null, riderNotifiedAt: r.riderNotifiedAt?.toISOString() ?? null,
    pickupVerifiedAt: r.pickupVerifiedAt?.toISOString() ?? null, dropoffVerifiedAt: r.dropoffVerifiedAt?.toISOString() ?? null,
    waitingReservedMinor: minorNumber(r.waitingReservedMinor), waitingChargedMinor: minorNumber(r.waitingChargedMinor),
    waitingEndsAt: r.waitingEndsAt?.toISOString() ?? null, cancellationKind: r.cancellationKind,
    settledAt: r.settledAt?.toISOString() ?? null, acceptedAt: r.acceptedAt?.toISOString() ?? null,
  };
}
export function pricingView(q: DrivePricingQuote): DrivePricingQuoteContract {
  const snapshot = q.pricingSnapshot && typeof q.pricingSnapshot === "object" ? q.pricingSnapshot as Record<string, any> : {};
  return {
    fareCaptureTiming: snapshot.policy?.fareCaptureTiming === "DRIVER_ACCEPTANCE" ? "DRIVER_ACCEPTANCE" : "BOOKING",
    riderNoShowChargeBps: snapshot.policy?.riderNoShowChargeBps ?? (snapshot.policy?.fareCaptureTiming === "DRIVER_ACCEPTANCE" ? 0 : CUSTOMER_CANCEL_BPS),
    pilot: snapshot.pilot !== false, waitingRounding: snapshot.policy?.waitingRounding, routeSource: snapshot.routeSource ?? "UNAVAILABLE", route: snapshot.route ?? null,
    waiting: snapshotWaitingTerms(q.pricingSnapshot), passengerSeats: q.rideClass === "GO" ? BAZAARA_PASSENGER_SEATS : q.rideClass === "TRAVELLERS" ? 8 : null,
    id: q.id, rideClass: q.rideClass as DriveRideClass, distanceMeters: q.distanceMeters, durationSeconds: q.durationSeconds, etaMinutes: Math.ceil(q.durationSeconds / 60),
    baseFareMinor: minorNumber(q.baseFareMinor), distanceFareMinor: minorNumber(q.distanceFareMinor), timeFareMinor: minorNumber(q.timeFareMinor), subtotalMinor: minorNumber(q.subtotalMinor),
    fuelAdjustmentMinor: minorNumber(q.fuelAdjustmentMinor), demandAdjustmentMinor: minorNumber(q.demandAdjustmentMinor), tollsMinor: minorNumber(q.tollsMinor), feesMinor: minorNumber(q.feesMinor), discountsMinor: minorNumber(q.discountsMinor),
    surgeBps: q.surgeBps, fuelIndexBps: q.fuelIndexBps, platformFeeBps: q.platformFeeBps, platformFeeMinor: minorNumber(q.platformFeeMinor), driverEarningsMinor: minorNumber(q.driverEarningsMinor),
    totalMinor: minorNumber(q.totalMinor), currency: q.currency, pricingRuleVersion: q.pricingRuleVersion, expiresAt: q.expiresAt.toISOString(),
    fuelDisclosure: { status: snapshot.fuelStatus ?? "UNAVAILABLE", source: snapshot.fuelSource ?? null, evidenceUrl: snapshot.fuelEvidenceUrl ?? null, effectiveFrom: snapshot.fuelEffectiveFrom ?? null, weightBps: snapshot.policy?.fuelWeightBps ?? 0, maxAdjustmentBps: snapshot.policy?.fuelMaxAdjustmentBps ?? 0 },
  };
}

export function pricingForDriver(q:DrivePricingQuote,rate:number){const row=pricingView(q),split=splitEntitlement(q.totalMinor,rate);return{...row,platformFeeBps:rate,platformFeeMinor:minorNumber(split.commission),driverEarningsMinor:minorNumber(split.driver)};}
