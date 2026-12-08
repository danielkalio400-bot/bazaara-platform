import {driveRecoveryRoutes} from './recovery-routes.js';
import {pauseAfterDutyTrip} from './duty-service.js';
import {assertIndependentDriveReview,assertDriveSupportClosure} from './incident-review.js';
import { driveCancellationRoutes } from './cancellation-routes.js';
import { cancellationReview, clearCancellationNotifications, verifyCancellationCode } from './cancellation.js';
import {requireDriveDriverScope} from "./access.js";
import { createHash, randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { db, Prisma, type DriveRide } from "@bazaara/db";
import { requireAuth, requireNativeScope } from "../auth.js";
import { requirePermission } from "../authorization.js";
import { env } from "../config.js";
import { AppError } from "../errors.js";
import { audit } from "../audit.js";
import { appendOutboxEvent } from "../outbox.js";
import { queueNotificationTx } from "../notifications/service.js";
import { assignNearestDriver, currentDriveRules } from "./service.js";
import { authorizeWaiting, captureReservedFare, creditSecuredDriverFare, driveCommand, fareHoldAmounts, releaseRideFare, reserveRideFare, settleRideFare, walletAccount, ledgerBalance } from "./finance.js";
import { basisPoints, BAZAARA_PASSENGER_SEATS, CURRENT_WAITING_TERMS, snapshotWaitingTerms, CLASSES, createPins, CUSTOMER_CANCEL_BPS, distanceMeters, DRIVER_CANCEL_BPS, DRIVER_NO_SHOW_BPS, DRIVE_RULE_VERSION, DROPOFF_METERS, matchesPin, minorNumber, openPins, PRE_TRIP, TERMINAL, validateTelemetry, waitingFee } from "./domain.js";
import { assertLivePolicy, currentPolicy, drivePolicySchema, hasGovernedFareTerms, jsonValue, priceWithPolicy, snapshotPolicy } from "./policy.js";
import {reserveRiderPlus,consumeRiderCancellation} from './rider-plus-service.js';
import {familyPayer,reservePromotion,bookingPickupNote} from "./program-service.js";
import { pricingView, rideView,pricingForDriver } from "./views.js";
import { roadRoute, roadRoutingAvailable, searchAddresses, addressSearchAvailable } from "./road-routing.js";
import { voiceAvailable } from "./voice-provider.js";
import { stopTripVoice } from "./voice-routes.js";
import { postJournal } from "@bazaara/ledger";
import { assertServiceArea, readServiceAreas } from "./service-areas.js";

const approachRoutes = new Map<string, { at: number; origin: { latitude: number; longitude: number }; route: Awaited<ReturnType<typeof roadRoute>> }>();
async function approachRoute(ride: DriveRide, point: { latitude: number; longitude: number; recordedAt: Date } | null, pickup: unknown) {
  if (!point || !PRE_TRIP.includes(ride.status) || Date.now() - +point.recordedAt > 30000) return null;
  const cached = approachRoutes.get(ride.id);
  if (cached && Date.now() - cached.at < 30000 && distanceMeters(cached.origin, point) < 100) return cached.route;
  try {
    const route = await roadRoute(point, place.parse(pickup));
    if (approachRoutes.size >= 1000) approachRoutes.delete(approachRoutes.keys().next().value!);
    approachRoutes.set(ride.id, { at: Date.now(), origin: point, route });
    return route;
  } catch { return null; }
}

const geo = z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) });
const place = geo.extend({ label: z.string().trim().min(2).max(240) });
const params = (request: FastifyRequest) => z.object({ id: z.string().min(1).max(120) }).parse(request.params);
const key = (request: FastifyRequest) => request.headers["idempotency-key"]?.toString().trim() ?? "";
const hashToken = (value: string) => createHash("sha256").update(value).digest("hex");
function assertParticipant(ride: DriveRide | null, userId: string): asserts ride is DriveRide {
  if (!ride || ![ride.riderUserId, ride.driverUserId].includes(userId)) throw new AppError("NOT_FOUND", "Ride not found", 404);
}
function assertActive(ride: DriveRide) {
  if (TERMINAL.includes(ride.status)) throw new AppError("CONFLICT", "This ride has ended", 409);
}
async function notice(tx: Prisma.TransactionClient, ride: DriveRide, title: string, body: string, category = "DRIVE", mandatory = true) {
  await queueNotificationTx(tx, { userId: ride.riderUserId, category, title, body, resourceType: "DriveRide", resourceId: ride.id, channels: ["IN_APP", "PUSH"], mandatory });
}
async function event(tx: Prisma.TransactionClient, rideId: string, type: string, actorId: string, payload: Record<string, unknown> = {}) {
  await tx.driveRideEvent.create({ data: { rideId, type, payload: jsonValue({ actorId, ...payload }) } });
}
async function assessPenalty(tx: Prisma.TransactionClient, ride: DriveRide & { quote: { totalMinor: bigint } }, type: string, rateBps: number, reason: string) {
  if (!ride.driverUserId) return;
  const amountMinor = basisPoints(ride.quote.totalMinor, rateBps);
  // No automatic negative driver balance. Recovery is a separately authorized,
  // reviewable financial operation under an approved contractual policy.
  await tx.driveDriverPenalty.create({ data: { rideId: ride.id, driverUserId: ride.driverUserId, type, rateBps, baseAmountMinor: ride.quote.totalMinor, amountMinor, status: "PENDING_REVIEW", reason } });
}
function telemetry(profile: { currentLatitude: number | null; currentLongitude: number | null; locationAccuracyMeters: number | null; lastLocationAt: Date | null; locationMocked?: boolean } | null) {
  if (env.DRIVE_LIVE_ENABLED && profile?.locationMocked) return null;
  return profile?.currentLatitude != null && profile.currentLongitude != null && profile.locationAccuracyMeters != null && profile.lastLocationAt ? { latitude: profile.currentLatitude, longitude: profile.currentLongitude, accuracyMeters: profile.locationAccuracyMeters, recordedAt: profile.lastLocationAt } : null;
}
async function finishCancellation(tx: Prisma.TransactionClient, ride: DriveRide, actor: "CUSTOMER" | "DRIVER" | "EXCEPTION", kind: string, actorId: string, reason: string, customerRateBps?: number) {
  const amounts = await releaseRideFare(tx, { rideId: ride.id, actor, reason, customerRateBps });
  await clearCancellationNotifications(tx, ride.id);
  const updated = await tx.driveRide.update({ where: { id: ride.id }, data: { status: "CANCELLED", cancellationKind: kind, cancelledAt: new Date(), cancellationReason: reason, fareFundingStatus: "RELEASED", platformChargeMinor: 0n, driverEarningsMinor: 0n, pinEnvelope: null } });
  await tx.driveDispatchOffer.updateMany({ where: { rideId: ride.id, status: { in: ["OFFERED", "ACCEPTED"] } }, data: { status: "CANCELLED", respondedAt: new Date() } });
  if (ride.driverUserId) { const profile = await tx.driveDriverProfile.findUniqueOrThrow({ where: { userId: ride.driverUserId } }); const dutyPaused=await pauseAfterDutyTrip(tx,ride.driverUserId,new Date(),profile.approvalStatus!=="APPROVED");await tx.driveDriverProfile.update({ where: { userId: ride.driverUserId }, data: { availability: profile.approvalStatus === "APPROVED"&&!dutyPaused ? "ONLINE" : "OFFLINE" } }); }
  await tx.driveTripShare.updateMany({ where: { rideId: ride.id, revokedAt: null }, data: { revokedAt: new Date() } });
  await event(tx, ride.id, kind, actorId, { reason, chargeMinor: amounts.chargeMinor.toString(), returnedMinor: amounts.returnedMinor.toString(), commissionMinor: "0" });
  await notice(tx, ride, "Ride cancelled", "Your receipt shows the cancellation charge, completed refund and released reservations.");
  return { ride: rideView(updated), chargeMinor: minorNumber(amounts.chargeMinor), returnedMinor: minorNumber(amounts.returnedMinor) };
}
async function pinCheck(tx: Prisma.TransactionClient, ride: DriveRide, phase: "pickup" | "dropoff", pin: string | undefined) {
  const locked = phase === "pickup" ? ride.pickupPinLockedUntil : ride.dropoffPinLockedUntil;
  if (locked && locked > new Date()) return { error: "Trip PIN verification is locked for 15 minutes", status: 423 };
  if (!ride.pinExpiresAt || ride.pinExpiresAt <= new Date()) return { error: "Trip codes expired. The rider must refresh the codes.", status: 409 };
  if (!pin || !matchesPin(pin, phase === "pickup" ? ride.riderPinHash : ride.dropoffPinHash)) {
    const previous = locked && locked <= new Date() ? 0 : phase === "pickup" ? ride.pickupPinAttempts : ride.dropoffPinAttempts;
    const count = previous + 1;
    const until = count >= 5 ? new Date(Date.now() + 15 * 60000) : null;
    await tx.driveRide.update({ where: { id: ride.id }, data: phase === "pickup" ? { pickupPinAttempts: count, pickupPinLockedUntil: until } : { dropoffPinAttempts: count, dropoffPinLockedUntil: until } });
    await event(tx, ride.id, "PIN_REJECTED", ride.driverUserId!, { phase, attempts: count });
    return { error: until ? "Too many incorrect codes. Verification is locked for 15 minutes." : "Incorrect trip PIN", status: until ? 423 : 403 };
  }
  return null;
}

export async function driveTripRoutes(app: FastifyInstance) {
  await driveRecoveryRoutes(app);
  await driveCancellationRoutes(app);
  app.get("/v1/drive/places", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async request => {
    const input = z.object({ q: z.string().trim().min(3).max(160), latitude: z.coerce.number().min(-90).max(90).optional(), longitude: z.coerce.number().min(-180).max(180).optional() }).parse(request.query);
    return { places: await searchAddresses(input.q, input.latitude != null && input.longitude != null ? { latitude: input.latitude, longitude: input.longitude } : undefined) };
  });
  app.get("/v1/drive/booking-policy", async () => {
    const policy = await currentPolicy();
    const waiting = policy.config.waitingTerms ?? CURRENT_WAITING_TERMS;
    const riderNoShowChargeBps = policy.config.riderNoShowChargeBps ?? (policy.config.fareCaptureTiming === "BOOKING" ? CUSTOMER_CANCEL_BPS : 0);
    return { version: DRIVE_RULE_VERSION, policyId: policy.id, pilot: policy.pilot, rideClasses: policy.config.enabledClasses, fareCaptureTiming: policy.config.fareCaptureTiming, depositBps: 5000, reservationBps: policy.config.fareCaptureTiming === "DRIVER_ACCEPTANCE" ? 10000 : 5000, platformBps: 1500, cancellationGraceMinutes: 10, cancellationCodeDelivery: "APP_NOTIFICATION", customerCancellationBps: CUSTOMER_CANCEL_BPS, customerNoShowBps: riderNoShowChargeBps, driverCancellationBps: DRIVER_CANCEL_BPS, driverNoShowBps: DRIVER_NO_SHOW_BPS, dropoffMeters: DROPOFF_METERS, waitingFreeMinutes: waiting.freeMinutes, waitingPerMinuteMinor: waiting.perMinuteMinor, waitingCapMinor: waiting.capMinor, passengerSeats: { GO: BAZAARA_PASSENGER_SEATS, COMFORT:4, XL:6, PREMIUM:4, TRAVELLERS:8 }, waitingRounding: policy.config.waitingRounding, pickupRadiusMeters: policy.config.pickupRadiusMeters, additionalWaitingAuthorizationRequired: true, maskedTelephonyAvailable: voiceAvailable(), addressSearchAvailable: addressSearchAvailable(), routeSource: roadRoutingAvailable() ? "OSRM" : null, fuelWeightBps: policy.config.fuelWeightBps, fuelMaxAdjustmentBps: policy.config.fuelMaxAdjustmentBps };
  });
  app.post("/v1/drive/pricing", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, async (request, reply) => {
    const input = z.object({ pickup: place, dropoff: place, rideClass: z.enum(CLASSES), scheduledFor: z.string().datetime().optional(), distanceMeters: z.number().int().min(200).max(500000).optional(), durationSeconds: z.number().int().min(60).max(86400).optional(), tollsMinor: z.literal(0).optional(), feesMinor: z.literal(0).optional(), discountsMinor: z.literal(0).optional() }).strict().parse(request.body);
    const policy = await currentPolicy();
    const distance = distanceMeters(input.pickup, input.dropoff);
    const areas = await readServiceAreas(db, env.REGION);
    assertServiceArea(areas, input.pickup, input.rideClass, input.scheduledFor ? new Date(input.scheduledFor) : new Date());
    if (distance < 100) throw new AppError("BAD_REQUEST", "Choose two distinct locations", 400);
    const route=await roadRoute(input.pickup,input.dropoff);
    const meters=route.distanceMeters,seconds=route.durationSeconds;
    const rules = await currentDriveRules();
    const calc = priceWithPolicy({ ...input, distanceMeters: meters, durationSeconds: seconds, fuelIndexBps: rules.fuelIndexBps }, policy.config);
    const quote = await db.drivePricingQuote.create({ data: { pickup: input.pickup, dropoff: input.dropoff, rideClass: input.rideClass, distanceMeters: meters, durationSeconds: seconds, ...calc, currency: env.CURRENCY, pricingRuleVersion: DRIVE_RULE_VERSION, pricingSnapshot: jsonValue({ policyId: policy.id, policy: policy.config, pilot: policy.pilot, waiting: policy.config.waitingTerms ?? CURRENT_WAITING_TERMS, fuelStatus: rules.fuelStatus, fuelSource: rules.fuelSource, fuelEvidenceUrl: rules.fuelEvidenceUrl, fuelEffectiveFrom: rules.fuelEffectiveFrom, routeSource: route.source, route }), expiresAt: new Date(Date.now() + 5 * 60000) } });
    return reply.code(201).send(pricingView(quote));
  });
  app.post("/v1/drive/rides", async (request, reply) => {
    const auth = await requireAuth(request);if(auth.channel==="NATIVE")requireNativeScope(auth,"drive.rider");
    const input = z.object({ quoteId: z.string().min(1), scheduledFor: z.string().datetime().optional(), pickupNotes: z.string().trim().max(500).optional(), familyId:z.string().regex(/^[A-Za-z0-9_-]{1,100}$/).optional(), promotionId:z.string().regex(/^[A-Za-z0-9_-]{1,100}$/).optional(), tripPurpose:z.enum(["PERSONAL","WORK"]).default("PERSONAL") }).strict().parse(request.body);
    const result = await driveCommand({ actorId: auth.userId, scope: "booking", key: key(request), payload: input, execute: async tx => {
      if (!env.DRIVE_LIVE_ENABLED) throw new AppError("CONFIGURATION_REQUIRED", "Live bookings have not been enabled", 503);
      const quote = await tx.drivePricingQuote.findUnique({ where: { id: input.quoteId } });
      if (!quote || quote.expiresAt <= new Date() || quote.confirmedAt) throw new AppError("CONFLICT", "Quote expired or was already booked", 409);
      if (quote.userId && quote.userId !== auth.userId) throw new AppError("FORBIDDEN", "Quote belongs to another rider", 403);
      const frozenPolicy = snapshotPolicy(quote.pricingSnapshot);
      if (env.DRIVE_LIVE_ENABLED) {
        assertLivePolicy(frozenPolicy);
        const snapshot = quote.pricingSnapshot as Record<string, any>;
        if (snapshot.pilot !== false || snapshot.route?.source !== "OSRM" || !voiceAvailable()) throw new AppError("CONFIGURATION_REQUIRED", "Live bookings require a live road quote and configured masked calls", 503);
      }
      const scheduled = input.scheduledFor ? new Date(input.scheduledFor) : null;
      if (scheduled && (scheduled.getTime() < Date.now() + 5 * 60000 || scheduled.getTime() > Date.now() + 90 * 86400000)) throw new AppError("BAD_REQUEST", "Schedule a ride between 5 minutes and 90 days from now", 400);
      const currentAreas = await readServiceAreas(tx, env.REGION);
      assertServiceArea(currentAreas, place.parse(quote.pickup), quote.rideClass, scheduled ?? new Date());
      const codes = createPins(env.DRIVE_PIN_ENCRYPTION_KEY ?? "");
      const pickupNotes=await bookingPickupNote(tx,auth.userId,input.pickupNotes);
      const ride = await tx.driveRide.create({ data: { quoteId: quote.id, riderUserId: auth.userId, tripPurpose:input.tripPurpose, ...codes, pinExpiresAt: new Date((scheduled?.getTime() ?? Date.now()) + 12 * 3600000), status: scheduled && scheduled.getTime() > Date.now() + 20 * 60000 ? "REQUESTED" : "MATCHING", scheduledFor: scheduled, pickupNotes, paymentMode: "WALLET", fareFundingStatus: frozenPolicy.fareCaptureTiming === "DRIVER_ACCEPTANCE" ? "RESERVED" : "DEPOSIT_AND_RESERVED", fundedAmountMinor: quote.totalMinor, platformChargeMinor: 0n, driverEarningsMinor: quote.driverEarningsMinor } });
      const payerUserId=await familyPayer(tx,{riderId:auth.userId,familyId:input.familyId,amountMinor:quote.totalMinor,rideId:ride.id,currency:quote.currency});
      await reserveRideFare(tx, { rideId: ride.id, riderUserId: auth.userId, payerUserId, amountMinor: quote.totalMinor, currency: quote.currency, captureTiming: frozenPolicy.fareCaptureTiming });
      await reservePromotion(tx,{id:input.promotionId,userId:auth.userId,payerUserId,rideId:ride.id,fareMinor:quote.totalMinor,currency:quote.currency});
      await reserveRiderPlus(tx,{rideId:ride.id,userId:auth.userId,payerUserId,fareMinor:quote.totalMinor,currency:quote.currency,premium:quote.rideClass==="PREMIUM"||Boolean(input.scheduledFor),promotionSelected:Boolean(input.promotionId)});
      const changed = await tx.drivePricingQuote.updateMany({ where: { id: quote.id, confirmedAt: null }, data: { confirmedAt: new Date() } });
      if (changed.count !== 1) throw new AppError("CONFLICT", "Quote was already booked", 409);
      await event(tx, ride.id, "PAYMENT_SECURED", auth.userId, { policyVersion: DRIVE_RULE_VERSION, quoteId: quote.id });
      await appendOutboxEvent(tx, { aggregateType: "DriveRide", aggregateId: ride.id, eventType: "drive.ride.requested", payload: { rideId: ride.id } });
      return { ride: rideView(ride) };
    } });
    const ride = await db.driveRide.findUniqueOrThrow({ where: { id: result.ride.id } });
    if (ride.status === "MATCHING") await assignNearestDriver(ride.id).catch(() => request.log.warn({ rideId: ride.id }, "Dispatch retry pending"));
    const codes = ride.pinEnvelope && !TERMINAL.includes(ride.status) ? openPins(ride.pinEnvelope, env.DRIVE_PIN_ENCRYPTION_KEY ?? "") : null;
    reply.header("cache-control", "no-store");
    return reply.code(201).send({ ...result, riderPin: ride.pickupVerifiedAt ? "" : codes?.pickup ?? "", dropoffPin: ride.pickupVerifiedAt ? codes?.dropoff ?? "" : "" });
  });
  app.get("/v1/drive/rides/:id/pins", async (request, reply) => {
    const auth = await requireAuth(request); const { id } = params(request);
    const ride = await db.driveRide.findFirst({ where: { id, riderUserId: auth.userId } });
    if (!ride || TERMINAL.includes(ride.status)) throw new AppError("NOT_FOUND", "Active rider codes not found", 404);
    if (!ride.pinEnvelope || !ride.pinExpiresAt || ride.pinExpiresAt <= new Date()) throw new AppError("CONFLICT", "Refresh your trip codes to continue", 409);
    const codes = openPins(ride.pinEnvelope, env.DRIVE_PIN_ENCRYPTION_KEY ?? "");
    reply.header("cache-control", "no-store");
    return { pickup: ride.pickupVerifiedAt ? null : codes.pickup, dropoff: ride.pickupVerifiedAt ? codes.dropoff : null, expiresAt: ride.pinExpiresAt?.toISOString() };
  });
  app.post("/v1/drive/rides/:id/pins/refresh", { config: { rateLimit: { max: 3, timeWindow: "15 minutes" } } }, async request => {
    const auth = await requireAuth(request); const { id } = params(request);
    return driveCommand({ actorId: auth.userId, scope: `pins:${id}`, key: key(request), payload: {}, execute: async tx => {
      const ride = await tx.driveRide.findFirst({ where: { id, riderUserId: auth.userId }, include: { quote: true } });
      if (!ride) throw new AppError("NOT_FOUND", "Ride not found", 404); assertActive(ride);
      if ((ride.pickupPinLockedUntil && ride.pickupPinLockedUntil > new Date()) || (ride.dropoffPinLockedUntil && ride.dropoffPinLockedUntil > new Date())) throw new AppError("CONFLICT", "Wait for the verification lock to expire before refreshing codes", 409);
      const codes = createPins(env.DRIVE_PIN_ENCRYPTION_KEY ?? "");
      await tx.driveRide.update({ where: { id }, data: { ...codes, pinExpiresAt: new Date(Date.now() + 12 * 3600000), pickupPinAttempts: 0, dropoffPinAttempts: 0, pickupPinLockedUntil: null, dropoffPinLockedUntil: null } });
      await event(tx, id, "CODES_REFRESHED", auth.userId); return { refreshed: true };
    } });
  });
  app.patch("/v1/drive/rides/:id/status", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, async request => {
    const auth = await requireAuth(request); const { id } = params(request);
    const input = z.object({ status: z.enum(["DRIVER_ARRIVING", "DRIVER_ARRIVED", "WAITING", "RIDER_VERIFIED", "IN_PROGRESS", "COMPLETED", "CANCELLED"]), reason: z.string().trim().min(3).max(500).optional(), riderPin: z.string().regex(/^\d{4}$/).optional(), dropoffPin: z.string().regex(/^\d{4}$/).optional(), actualLocation: geo.optional(), exceptionId: z.string().min(1).optional(), challengeId: z.string().min(1).max(120).optional(), cancellationCode: z.string().regex(/^\d{6}$/).optional() }).strict().parse(request.body);
    const result = await driveCommand<any>({ actorId: auth.userId, scope: `status:${id}`, key: key(request), payload: input, execute: async tx => {
      const ride = await tx.driveRide.findUnique({ where: { id }, include: { quote: true, fareHold: true } });
      assertParticipant(ride, auth.userId);
      if (input.status === "CANCELLED") {
        assertActive(ride);
        const rider = ride.riderUserId === auth.userId;
        if (!rider) requireDriveDriverScope(auth);
        const verification = await verifyCancellationCode(tx, ride, auth.userId, input);
        if ('failure' in verification) return verification;
        if(rider&&verification.review.plusWaiver)await consumeRiderCancellation(tx,id,auth.userId);
        if (!rider && verification.review.feeBps > 0) await assessPenalty(tx, ride, "CANCEL_AFTER_ACCEPT", verification.review.feeBps, verification.reason);
        return finishCancellation(tx, ride, ride.fareHold?.legacy ? "EXCEPTION" : rider ? "CUSTOMER" : "DRIVER", rider ? "CUSTOMER_CANCELLED" : "DRIVER_CANCELLED", auth.userId, verification.reason, verification.review.feeBps);
      }
      requireDriveDriverScope(auth);
      if (ride.driverUserId !== auth.userId) throw new AppError("FORBIDDEN", "Only the assigned driver may update this trip", 403);
      assertActive(ride);
      const policy = snapshotPolicy(ride.quote.pricingSnapshot);
      const waiting = snapshotWaitingTerms(ride.quote.pricingSnapshot);
      const profile = await tx.driveDriverProfile.findUnique({ where: { userId: auth.userId } });
      const location = telemetry(profile);
      const now = new Date();
      if (input.status === "DRIVER_ARRIVING") {
        if (ride.status !== "DRIVER_ASSIGNED") throw new AppError("CONFLICT", "Driver has already left for pickup", 409);
      } else if (input.status === "DRIVER_ARRIVED") {
        if (ride.status !== "DRIVER_ARRIVING") throw new AppError("CONFLICT", "Arrival requires an accepted trip and pickup navigation", 409);
        validateTelemetry(place.parse(ride.quote.pickup), location, policy.pickupRadiusMeters, policy.pickupAccuracyMeters, now);
        await notice(tx, ride, "Your driver has arrived", `${waiting.freeMinutes} minutes are free. Then ₦${waiting.perMinuteMinor / 100} per minute, capped at ₦${(waiting.capMinor / 100).toLocaleString("en-NG")}. Extra Wallet authorization is required.`);
        await tx.driveRide.update({ where: { id }, data: { arrivedAt: now, riderNotifiedAt: now } });
      } else if (input.status === "WAITING") {
        if (ride.status !== "DRIVER_ARRIVED") throw new AppError("CONFLICT", "Waiting can start only after verified arrival", 409);
      } else if (["RIDER_VERIFIED", "IN_PROGRESS"].includes(input.status)) {
        if (!["DRIVER_ARRIVED", "WAITING"].includes(ride.status)) throw new AppError("CONFLICT", "Verify arrival before starting the trip", 409);
        validateTelemetry(place.parse(ride.quote.pickup), location, policy.pickupRadiusMeters, policy.pickupAccuracyMeters, now);
        const failed = await pinCheck(tx, ride, "pickup", input.riderPin);
        if (failed) return { failure: failed };
        await captureReservedFare(tx, id);
        await creditSecuredDriverFare(tx, id, auth.userId);
        const meter = waitingFee(ride.arrivedAt, ride.riderNotifiedAt, now, policy.waitingRounding, waiting);
        const charge = meter < ride.waitingReservedMinor ? meter : ride.waitingReservedMinor;
        await tx.driveRide.update({ where: { id }, data: { status: "IN_PROGRESS", pickupVerifiedAt: now, startedAt: now, waitingEndsAt: now, waitingChargedMinor: charge, fareFundingStatus: "CAPTURED", pickupPinAttempts: 0, pickupPinLockedUntil: null } });
        if (meter > charge) await event(tx, id, "WAITING_NOT_COLLECTED", auth.userId, { estimatedMinor: meter.toString(), authorizedChargeMinor: charge.toString(), reason: "No authorization; no negative balance or automatic debt" });
        await event(tx, id, "PICKUP_VERIFIED", auth.userId);
        await notice(tx, ride, "Trip started", "The reserved half of your fare was captured. Your separate drop-off code is now available. The driver’s net fare and commission are secured until verified completion.");
        return { ride: rideView(await tx.driveRide.findUniqueOrThrow({ where: { id } })) };
      } else if (input.status === "COMPLETED") {
        if (ride.status !== "IN_PROGRESS" || !ride.pickupVerifiedAt) throw new AppError("CONFLICT", "A verified pickup is required before completion", 409);
        let exception = null;
        if (input.exceptionId) {
          exception = await tx.driveLocationException.findFirst({ where: { id: input.exceptionId, rideId: id, status: "APPROVED", usedAt: null, expiresAt: { gt: now } } });
          if (!exception) throw new AppError("CONFLICT", "Location exception is missing, expired or already used", 409);
        }
        const destination = place.parse(ride.quote.dropoff);
        let distance: number;
        if (exception) {
          const approvedPoint = geo.parse(exception.actualLocation);
          validateTelemetry(approvedPoint, location, DROPOFF_METERS, policy.dropoffAccuracyMeters, now);
          if (!location) throw new AppError("CONFLICT", "A current driver location is required", 409);
          distance = Math.ceil(distanceMeters(destination, location));
        } else distance = validateTelemetry(destination, location, DROPOFF_METERS, policy.dropoffAccuracyMeters, now);
        const failed = await pinCheck(tx, ride, "dropoff", input.dropoffPin);
        if (failed) return { failure: failed };
        const settlement = await settleRideFare(tx, { rideId: id, driverUserId: auth.userId, currency: ride.quote.currency, waitingMinor: ride.waitingChargedMinor });
        await tx.driveRide.update({ where: { id }, data: { status: "COMPLETED", dropoffVerifiedAt: now, completedAt: now, settledAt: now, fareFundingStatus: "SETTLED", platformChargeMinor: settlement.platformMinor, platformChargeSecuredAt: now, actualDropoffLatitude: location?.latitude, actualDropoffLongitude: location?.longitude, actualDropoffDistanceMeters: distance, dropoffOverrideReason: exception?.decisionReason, pinEnvelope: null, waitingReservedMinor: 0n, dropoffPinAttempts: 0, dropoffPinLockedUntil: null } });
        if (exception) await tx.driveLocationException.update({ where: { id: exception.id }, data: { usedAt: now } });
        await clearCancellationNotifications(tx, id);
        await tx.driveTripShare.updateMany({ where: { rideId: id, revokedAt: null }, data: { revokedAt: now } });
        await event(tx, id, "COMPLETED_AND_SETTLED", auth.userId, { distanceMeters: distance, exceptionId: exception?.id ?? null, platformMinor: settlement.platformMinor.toString() });
        await notice(tx, ride, "Trip completed", "Your Drive receipt and Wallet settlement are ready.", "DRIVE_EARNINGS_RIDER", false);
        await queueNotificationTx(tx, {userId:auth.userId,category:"DRIVE_EARNINGS_DRIVER",title:"Trip earnings settled",body:"Your completed trip receipt and Drive earnings are ready.",resourceType:"DriveRide",resourceId:id,channels:["IN_APP","PUSH"],mandatory:false});
        return { ride: rideView(await tx.driveRide.findUniqueOrThrow({ where: { id } })) };
      }
      const updated = await tx.driveRide.update({ where: { id }, data: { status: input.status } });
      await event(tx, id, `STATUS_${input.status}`, auth.userId);
      return { ride: rideView(updated) };
    } });
    if (result.failure) throw new AppError("FORBIDDEN", result.failure.error, result.failure.status);
    if (result.ride && TERMINAL.includes(result.ride.status)) await stopTripVoice(id).catch(() => request.log.warn("Trip call cleanup pending"));
    return result;
  });
  app.get("/v1/drive/rides/:id/live", async (request, reply) => {
    const auth = await requireAuth(request); const { id } = params(request);
    const ride = await db.driveRide.findUnique({ where: { id }, include: { quote: true, fareHold: true } });
    assertParticipant(ride, auth.userId);
    const profile = ride.driverUserId && !TERMINAL.includes(ride.status) ? await db.driveDriverProfile.findUnique({ where: { userId: ride.driverUserId } }) : null;
    const point = telemetry(profile);
    const policy = ride.quote.pricingRuleVersion === DRIVE_RULE_VERSION ? snapshotPolicy(ride.quote.pricingSnapshot) : null;
    const waitingMinor = policy ? waitingFee(ride.arrivedAt, ride.riderNotifiedAt, ride.waitingEndsAt ?? new Date(), policy.waitingRounding, snapshotWaitingTerms(ride.quote.pricingSnapshot)) : 0n;
    reply.header("cache-control", "no-store");
    const hold = ride.fareHold;
    const amounts = hold?.status === "HELD" ? fareHoldAmounts(hold) : null;
    return { ride: rideView(ride), approachRoute: await approachRoute(ride, point, ride.quote.pickup), pickup: ride.quote.pickup, dropoff: ride.quote.dropoff, location: point ? { ...point, recordedAt: point.recordedAt.toISOString(), stale: Date.now() - point.recordedAt.getTime() > 30000 } : null, serverTime: new Date().toISOString(), waitingMinor: minorNumber(waitingMinor), waitingAuthorizedMinor: minorNumber(ride.waitingReservedMinor), waitingRounding: policy?.waitingRounding, waiting: snapshotWaitingTerms(ride.quote.pricingSnapshot), depositMinor: minorNumber(hold?.depositMinor ?? 0n), reservedMinor: minorNumber(amounts?.reserved ?? 0n), capturedFareMinor: minorNumber(amounts?.captured ?? 0n), firstCapturedAt: hold?.firstCapturedAt?.toISOString() ?? null, capturedAt: hold?.capturedAt?.toISOString() ?? null };
  });
  app.post("/v1/drive/rides/:id/waiting-authorization", async request => {
    const auth = await requireAuth(request); const { id } = params(request);
    const input = z.object({ maximumMinor: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER), accept: z.literal(true) }).strict().parse(request.body);
    return driveCommand({ actorId: auth.userId, scope: `waiting:${id}`, key: key(request), payload: input, execute: async tx => {
      const ride = await tx.driveRide.findFirst({ where: { id, riderUserId: auth.userId }, include: { quote: true } });
      if (!ride) throw new AppError("NOT_FOUND", "Ride not found", 404);
      if (!PRE_TRIP.includes(ride.status)) throw new AppError("CONFLICT", "Waiting authorization is available before pickup only", 409);
      const terms = snapshotWaitingTerms(ride.quote.pricingSnapshot);
      if (input.maximumMinor < terms.perMinuteMinor || input.maximumMinor > terms.capMinor) throw new AppError("BAD_REQUEST", "Waiting authorization must fit this ride’s accepted rate and cap", 400);
      await authorizeWaiting(tx, id, BigInt(input.maximumMinor));
      await event(tx, id, "WAITING_AUTHORIZED", auth.userId, { maximumMinor: input.maximumMinor });
      return { authorizedMinor: input.maximumMinor };
    } });
  });
  app.get("/v1/drive/rides/:id/receipt", async request => {
    const auth = await requireAuth(request); const { id } = params(request);
    const ride = await db.driveRide.findUnique({ where: { id }, include: { quote: true, fareHold: true, penalties: true } }); assertParticipant(ride, auth.userId);
    const plus=auth.userId===ride.riderUserId?await db.driveRiderPlusTrip.findUnique({where:{rideId:id}}):null;
    const references = await db.ledgerTransaction.findMany({ where: { reference: { in: [`drive-deposit:${id}`, `drive-reserve:${id}`, `drive-capture:${id}`, `drive-refund:${id}`, `drive-release:${id}`, `drive-cancellation-charge:${id}`, `drive-settlement:${id}`, `drive-driver-credit:${id}`, `drive-driver-credit-release:${id}`, `drive-wait-charge:${id}`, `drive-wait-release:${id}`, ...(auth.userId===ride.riderUserId?[`rider-plus-cashback:${id}`, `rider-plus-return:${id}`]:[])] } }, select: { reference: true, kind: true, createdAt: true } });
    return { riderPlus:plus?{cashbackMinor:minorNumber(plus.cashbackMinor),status:plus.status,cancellationWaived:plus.cancellationWaived}:null,ride: rideView(ride), pricing: pricingForDriver(ride.quote,ride.platformFeeBps), policyVersion: ride.quote.pricingRuleVersion, fare: ride.fareHold ? { status: ride.fareHold.status, captureTiming: ride.fareHold.captureTiming, firstCapturedAt: ride.fareHold.firstCapturedAt, depositMinor: minorNumber(ride.fareHold.depositMinor), reservedMinor: minorNumber(ride.fareHold.reservedMinor), capturedAt: ride.fareHold.capturedAt, settlement: ride.fareHold.settlement } : null, waitingMinor: minorNumber(ride.waitingChargedMinor), commissionMinor: ride.status === "COMPLETED" ? minorNumber(ride.platformChargeMinor) : 0, penalties: auth.userId === ride.driverUserId ? ride.penalties.map(p => ({ id: p.id, type: p.type, status: p.status, amountMinor: minorNumber(p.amountMinor), reason: p.reason })) : [], ledgerReferences: references, supportReference: id };
  });

  app.post("/v1/drive/rides/:id/shares", async (request, reply) => {
    const auth = await requireAuth(request); const { id } = params(request);
    const input = z.object({ minutes: z.number().int().min(5).max(120).default(30), consent: z.literal(true) }).strict().parse(request.body);
    const token = randomBytes(32).toString("base64url");
    const share = await db.$transaction(async tx => {
      const ride = await tx.driveRide.findFirst({ where: { id, riderUserId: auth.userId } }); if (!ride) throw new AppError("NOT_FOUND", "Ride not found", 404); assertActive(ride);
      const active = await tx.driveTripShare.count({ where: { rideId: id, revokedAt: null, expiresAt: { gt: new Date() } } });
      if (active >= 5) throw new AppError("CONFLICT", "Revoke an existing share before creating another", 409);
      const row = await tx.driveTripShare.create({ data: { rideId: id, createdBy: auth.userId, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + input.minutes * 60000) } });
      await event(tx, id, "TRIP_SHARED", auth.userId, { shareId: row.id, expiresAt: row.expiresAt.toISOString() }); return row;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    reply.header("cache-control", "no-store"); return reply.code(201).send({ id: share.id, token, expiresAt: share.expiresAt });
  });
  app.post("/v1/drive/rides/:id/shares/revoke", async request => {
    const auth = await requireAuth(request); const { id } = params(request);
    return driveCommand({ actorId: auth.userId, scope: `revoke:${id}`, key: key(request), payload: {}, execute: async tx => {
      const ride = await tx.driveRide.findFirst({ where: { id, riderUserId: auth.userId } }); if (!ride) throw new AppError("NOT_FOUND", "Ride not found", 404);
      await tx.driveTripShare.updateMany({ where: { rideId: id, revokedAt: null }, data: { revokedAt: new Date() } }); await event(tx, id, "SHARES_REVOKED", auth.userId); return { revoked: true };
    } });
  });
  app.post("/v1/drive/shared-trip", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, async (request, reply) => {
    const { token } = z.object({ token: z.string().min(40).max(64) }).strict().parse(request.body);
    const share = await db.driveTripShare.findUnique({ where: { tokenHash: hashToken(token) }, include: { ride: { include: { quote: true } } } });
    if (!share || share.revokedAt || share.expiresAt <= new Date() || TERMINAL.includes(share.ride.status)) throw new AppError("NOT_FOUND", "Trip sharing ended or this link was revoked", 404);
    const profile = share.ride.driverUserId ? await db.driveDriverProfile.findUnique({ where: { userId: share.ride.driverUserId } }) : null;
    const point = telemetry(profile);
    reply.header("cache-control", "no-store");
    return { status: share.ride.status, expiresAt: share.expiresAt, location: point && Date.now() - point.recordedAt.getTime() <= 30000 ? { latitude: point.latitude, longitude: point.longitude, accuracyMeters: point.accuracyMeters, recordedAt: point.recordedAt } : null, pickup: share.ride.quote.pickup, dropoff: share.ride.quote.dropoff, indicativeTripMinutes: Math.ceil(share.ride.quote.durationSeconds / 60) };
  });
  app.post("/v1/drive/rides/:id/incidents", async (request, reply) => {
    const auth = await requireAuth(request); const { id } = params(request);
    const input = z.object({ category: z.enum(["SAFETY", "HARASSMENT", "ROUTE", "LOCATION", "PAYMENT", "NO_SHOW", "OTHER"]), description: z.string().trim().min(10).max(4000) }).strict().parse(request.body);
    const result = await driveCommand({ actorId: auth.userId, scope: `incident:${id}`, key: key(request), payload: input, execute: async tx => {
      const ride = await tx.driveRide.findUnique({ where: { id } }); assertParticipant(ride, auth.userId);
      const incident = await tx.driveIncident.create({ data: { rideId: id, reporterUserId: auth.userId, ...input } });
      await event(tx, id, "INCIDENT_REPORTED", auth.userId, { incidentId: incident.id, category: input.category });
      return { incident: { id: incident.id, status: incident.status, category: incident.category } };
    } }); return reply.code(201).send(result);
  });
  app.get("/v1/drive/rides/:id/messages", async (request, reply) => {
    const auth = await requireAuth(request); const { id } = params(request); const ride = await db.driveRide.findUnique({ where: { id } }); assertParticipant(ride, auth.userId);
    reply.header("cache-control", "no-store");
    const messages = await db.driveMessage.findMany({ where: { rideId: id }, orderBy: { createdAt: "desc" }, take: 100 });
    return { messages: messages.reverse().map(m => ({ id: m.id, mine: m.senderUserId === auth.userId, text: m.text, createdAt: m.createdAt })), writable: !TERMINAL.includes(ride.status) && Boolean(ride.driverUserId) };
  });
  app.post("/v1/drive/rides/:id/messages", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async request => {
    const auth = await requireAuth(request); const { id } = params(request); const input = z.object({ text: z.string().trim().min(1).max(1000) }).strict().parse(request.body);
    return driveCommand({ actorId: auth.userId, scope: `message:${id}`, key: key(request), payload: input, execute: async tx => {
      const ride = await tx.driveRide.findUnique({ where: { id } }); assertParticipant(ride, auth.userId); assertActive(ride);
      if (!ride.driverUserId) throw new AppError("CONFLICT", "A driver must be assigned before messaging", 409);
      const message = await tx.driveMessage.create({ data: { rideId: id, senderUserId: auth.userId, text: input.text } }); return { id: message.id, createdAt: message.createdAt.toISOString() };
    } });
  });
  app.post("/v1/drive/rides/:id/location-exceptions", async request => {
    const auth = await requireAuth(request); requireDriveDriverScope(auth); const { id } = params(request);
    const input = z.object({ reason: z.string().trim().min(10).max(2000) }).strict().parse(request.body);
    return driveCommand({ actorId: auth.userId, scope: `exception:${id}`, key: key(request), payload: input, execute: async tx => {
      const ride = await tx.driveRide.findFirst({ where: { id, driverUserId: auth.userId, status: "IN_PROGRESS" }, include: { quote: true } }); if (!ride) throw new AppError("NOT_FOUND", "Active trip not found", 404);
      const profile = await tx.driveDriverProfile.findUnique({ where: { userId: auth.userId } }); const point = telemetry(profile);
      if (!point) throw new AppError("CONFLICT", "Refresh location before requesting a safe-stop review", 409);
      validateTelemetry(point, point, DROPOFF_METERS, snapshotPolicy(ride.quote.pricingSnapshot).dropoffAccuracyMeters);
      const exception = await tx.driveLocationException.create({ data: { rideId: id, requestedBy: auth.userId, reason: input.reason, actualLocation: jsonValue(point), expiresAt: new Date(Date.now() + 30 * 60000) } });
      await event(tx, id, "LOCATION_EXCEPTION_REQUESTED", auth.userId, { exceptionId: exception.id }); return { id: exception.id, status: exception.status, expiresAt: exception.expiresAt };
    } });
  });

  // Operations decisions use the mobility permission rather than seller/order access.
  app.get("/v1/admin/drive/review", async request => {
    const auth = await requirePermission(request, "operations.mobility.manage");
    const [incidents, exceptions, penalties, policies] = await Promise.all([
      db.driveIncident.findMany({ where: { status: "OPEN" }, orderBy: { createdAt: "asc" }, take: 100 }),
      db.driveLocationException.findMany({ where: { status: "PENDING", expiresAt: { gt: new Date() } }, take: 100 }),
      db.driveDriverPenalty.findMany({ where: { status: "PENDING_REVIEW" }, take: 100 }),
      db.drivePolicy.findMany({ where: { region: env.REGION }, orderBy: { createdAt: "desc" }, take: 30 }),
    ]);
    await audit({ actorUserId: auth.userId, action: "drive.restricted-review.read", resourceType: "DriveReview", requestId: request.id });
    return { incidents, exceptions, penalties: penalties.map(p => ({ ...p, baseAmountMinor: minorNumber(p.baseAmountMinor), amountMinor: minorNumber(p.amountMinor) })), policies };
  });
  app.post("/v1/admin/drive/rides/:id/no-show", async request => {
    const auth = await requirePermission(request, "operations.mobility.manage"); const { id } = params(request);
    const input = z.object({ party: z.enum(["CUSTOMER", "DRIVER", "EXCEPTION"]), evidence: z.string().trim().min(20).max(2000) }).strict().parse(request.body);
    return driveCommand({ actorId: auth.userId, scope: `no-show:${id}`, key: key(request), payload: input, execute: async tx => {
      const ride = await tx.driveRide.findUnique({ where: { id }, include: { quote: true } });
      if (!ride || !PRE_TRIP.includes(ride.status)) throw new AppError("CONFLICT", "Only a pre-trip booking may be reviewed as a no-show", 409);
      if ([ride.riderUserId, ride.driverUserId].includes(auth.userId)) throw new AppError("FORBIDDEN", "An independent Operations reviewer must decide this case", 403);
      let customerChargeBps: number | undefined;
      if (input.party === "CUSTOMER") {
        const waiting = snapshotWaitingTerms(ride.quote.pricingSnapshot);
        if (!ride.arrivedAt || !ride.riderNotifiedAt || Date.now() - Math.max(ride.arrivedAt.getTime(), ride.riderNotifiedAt.getTime()) < waiting.freeMinutes * 60000) throw new AppError("CONFLICT", "Verified arrival, notification and the free waiting period are required", 409);
        const policy = snapshotPolicy(ride.quote.pricingSnapshot);
        customerChargeBps = policy.riderNoShowChargeBps ?? (policy.fareCaptureTiming === "BOOKING" ? CUSTOMER_CANCEL_BPS : 0);
        const profile = await tx.driveDriverProfile.findUnique({ where: { userId: ride.driverUserId ?? "" } });
        validateTelemetry(place.parse(ride.quote.pickup), telemetry(profile), policy.pickupRadiusMeters, policy.pickupAccuracyMeters);
      }
      if (input.party === "DRIVER") {
        if (!ride.driverUserId || ride.arrivedAt) throw new AppError("CONFLICT", "Driver no-show requires an assigned driver and no verified arrival", 409);
        await assessPenalty(tx, ride, "DRIVER_NO_SHOW", DRIVER_NO_SHOW_BPS, input.evidence);
      }
      return finishCancellation(tx, ride, input.party, `${input.party}_NO_SHOW`, auth.userId, input.evidence, customerChargeBps);
    } });
  });
  app.post("/v1/admin/drive/exceptions/:id/decision", async request => {
    const auth = await requirePermission(request, "operations.mobility.manage"); const { id } = params(request);
    const input = z.object({ approve: z.boolean(), reason: z.string().trim().min(10).max(2000), safeStop: geo.optional() }).strict().parse(request.body);
    return driveCommand({ actorId: auth.userId, scope: `exception-decision:${id}`, key: key(request), payload: input, execute: async tx => {
      const row = await tx.driveLocationException.findUnique({ where: { id }, include: { ride: true } });
      if (!row || row.status !== "PENDING" || row.expiresAt <= new Date() || row.ride.status !== "IN_PROGRESS") throw new AppError("CONFLICT", "Exception is no longer reviewable", 409);
      if ([row.requestedBy, row.ride.riderUserId].includes(auth.userId)) throw new AppError("FORBIDDEN", "Independent review is required", 403);
      if (input.approve) {
        const recorded = geo.parse(row.actualLocation);
        if (input.safeStop && (input.safeStop.latitude !== recorded.latitude || input.safeStop.longitude !== recorded.longitude))
          throw new AppError("BAD_REQUEST", "Review the driver's recorded safe-stop location.", 400);
      }
      await tx.driveLocationException.update({ where: { id }, data: { status: input.approve ? "APPROVED" : "REJECTED", approvedByUserId: auth.userId, decisionReason: input.reason, decidedAt: new Date(), expiresAt: new Date(Date.now() + 10 * 60000) } });
      await event(tx, row.rideId, "LOCATION_EXCEPTION_DECIDED", auth.userId, { exceptionId: id, approved: input.approve, reason: input.reason });
      await tx.auditLog.create({ data: { actorUserId: auth.userId, action: "drive.safe-stop.decided", resourceType: "DriveLocationException", resourceId: id, requestId: request.id, metadata: { rideId: row.rideId, approved: input.approve, reason: input.reason } } });
      return { decided: true };
    } });
  });
  app.post("/v1/admin/drive/incidents/:id/resolve", async request => {
    const auth = await requirePermission(request, "support.manage"); const { id } = params(request); const input = z.object({ resolution: z.string().trim().min(10).max(4000) }).strict().parse(request.body);
    return driveCommand({ actorId: auth.userId, scope: `incident-resolve:${id}`, key: key(request), payload: input, execute: async tx => {
      const row = await tx.driveIncident.findUniqueOrThrow({ where: { id },include:{ride:{select:{riderUserId:true,driverUserId:true}}} });
      if(row.status==='RESOLVED')throw new AppError('CONFLICT','This incident has already been resolved.',409);
      await assertIndependentDriveReview(tx,{actorId:auth.userId,reporterId:row.reporterUserId,riderId:row.ride.riderUserId,driverId:row.ride.driverUserId,safety:['SAFETY','HARASSMENT'].includes(row.category)});
      const linked=await tx.supportCase.findMany({where:{channel:'DRIVE',context:{path:['driveIncidentId'],equals:id}}});
      for(const support of linked){await assertDriveSupportClosure(tx,support,auth.userId);await tx.supportCase.update({where:{id:support.id},data:{status:'RESOLVED',resolvedAt:new Date(),closedAt:null,lastActivityAt:new Date()}});}
      await tx.auditLog.create({data:{actorUserId:auth.userId,action:'drive.incident.resolved',resourceType:'DriveIncident',resourceId:id,requestId:request.id,metadata:{linkedSupportCases:linked.map(item=>item.id)}}});
      await tx.driveIncident.update({ where: { id }, data: { status: "RESOLVED", resolution: input.resolution, reviewedByUserId: auth.userId } }); await event(tx, row.rideId, "INCIDENT_RESOLVED", auth.userId, { incidentId: id }); return { resolved: true };
    } });
  });
  app.post("/v1/admin/drive/penalties/:id/decision", async request => {
    const auth = await requirePermission(request, "payout.manage"); const { id } = params(request);
    const input = z.object({ action: z.enum(["DISMISS", "RECOVER"]), reason: z.string().trim().min(10).max(2000) }).strict().parse(request.body);
    const policy = await currentPolicy();
    return driveCommand({ actorId: auth.userId, scope: `penalty:${id}`, key: key(request), payload: input, execute: async tx => {
      const row = await tx.driveDriverPenalty.findUniqueOrThrow({ where: { id }, include: { ride: { include: { quote: true } } } });
      if (row.status !== "PENDING_REVIEW") throw new AppError("CONFLICT", "Penalty was already decided", 409);
      if ([row.driverUserId, row.ride.riderUserId].includes(auth.userId)) throw new AppError("FORBIDDEN", "Independent financial review is required", 403);
      if (input.action === "RECOVER") {
        if (!policy.config.driverPenaltyRecoveryAllowed) throw new AppError("CONFIGURATION_REQUIRED", "Contractual penalty recovery has not been approved", 409);
        const driver = await walletAccount(tx, `drive-driver:${row.driverUserId}`, row.ride.quote.currency, row.driverUserId);
        const suspense = await walletAccount(tx, "system:drive-charge-suspense", row.ride.quote.currency);
        const profile = await tx.driveDriverProfile.findUniqueOrThrow({ where: { userId: row.driverUserId } });
        const balance = await ledgerBalance(tx, driver.account.id);
        if (balance !== profile.walletBalanceMinor || balance < row.amountMinor) throw new AppError("CONFLICT", "Recovery requires reconciled, settled earnings and cannot create a negative balance", 409);
        await postJournal(tx, { reference: `drive-penalty:${id}`, kind: "DRIVE_PENALTY_RECOVERY", currency: row.ride.quote.currency, description: input.reason, lines: [{ accountId: driver.account.id, direction: "DEBIT", amountMinor: row.amountMinor }, { accountId: suspense.account.id, direction: "CREDIT", amountMinor: row.amountMinor }] });
        const updated = await tx.driveDriverProfile.update({ where: { userId: row.driverUserId }, data: { walletBalanceMinor: { decrement: row.amountMinor } } });
        await tx.driveDriverLedgerEntry.create({ data: { driverUserId: row.driverUserId, rideId: row.rideId, type: "PENALTY_RECOVERY", amountMinor: -row.amountMinor, balanceAfterMinor: updated.walletBalanceMinor } });
      }
      await tx.driveDriverPenalty.update({ where: { id }, data: { status: input.action === "RECOVER" ? "RECOVERED" : "DISMISSED" } });
      await event(tx, row.rideId, "PENALTY_DECIDED", auth.userId, { penaltyId: id, action: input.action, reason: input.reason }); return { decided: true };
    } });
  });
  app.get("/v1/admin/drive/policies", async (request, reply) => {
    const actor = await requirePermission(request, "operations.mobility.manage");
    const now = new Date();
    const base = { region: env.REGION };
    const orderBy = [{ effectiveFrom: "desc" as const }, { createdAt: "desc" as const }];
    const [current, pending] = await Promise.all([
      db.drivePolicy.findFirst({ where: { ...base, status: "APPROVED", effectiveFrom: { lte: now } }, orderBy }),
      db.drivePolicy.findMany({ where: { ...base, OR: [{ status: "PENDING" }, { status: "APPROVED", effectiveFrom: { gt: now } }] }, orderBy, take: 30 }),
    ]);
    reply.header("cache-control", "private, no-store");
    return { liveEnabled: env.DRIVE_LIVE_ENABLED, current, pending, viewerId: actor.userId };
  });
  app.post("/v1/admin/drive/policies", async request => {
    const auth = await requirePermission(request, "operations.mobility.manage");
    const input = z.object({ config: drivePolicySchema, effectiveFrom: z.string().datetime(), basedOnPolicyId: z.string().min(1).max(180).optional() }).strict().parse(request.body);
    if (hasGovernedFareTerms(input.config) || input.basedOnPolicyId) await requirePermission(request, "admin.feature_flags");
    return driveCommand({ actorId: auth.userId, scope: "policy-proposal", key: key(request), payload: input, execute: async tx => {
      if (input.basedOnPolicyId) {
        const active = await tx.drivePolicy.findFirst({
          where: { region: env.REGION, status: "APPROVED", effectiveFrom: { lte: new Date() } },
          orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }],
          select: { id: true },
        });
        if (active?.id !== input.basedOnPolicyId) throw new AppError("CONFLICT", "The regional policy changed. Refresh it before proposing another version.", 409);
      }
      const row = await tx.drivePolicy.create({ data: { region: env.REGION, config: jsonValue({ ...input.config, basedOnPolicyId: input.basedOnPolicyId }), effectiveFrom: new Date(input.effectiveFrom), proposedByUserId: auth.userId } });
      await tx.auditLog.create({ data: { actorUserId: auth.userId, action: "drive.policy.proposed", resourceType: "DrivePolicy", resourceId: row.id } }); return { id: row.id, status: row.status };
    } });
  });
  app.post("/v1/admin/drive/policies/:id/approve", async request => {
    const auth = await requirePermission(request, "operations.mobility.manage"); const { id } = params(request);
    return driveCommand({ actorId: auth.userId, scope: `policy-approval:${id}`, key: key(request), payload: {}, execute: async tx => {
      const row = await tx.drivePolicy.findUnique({ where: { id } });
      if (!row || row.region !== env.REGION || row.status !== "PENDING") throw new AppError("CONFLICT", "Policy is not awaiting approval", 409);
      if (row.proposedByUserId === auth.userId) throw new AppError("FORBIDDEN", "A second authorized reviewer must approve this policy", 403);
      const config = drivePolicySchema.parse(row.config);
      if (config.launchApproved) assertLivePolicy(config);
      const basedOnPolicyId = z.object({ basedOnPolicyId: z.string().optional() }).parse(row.config).basedOnPolicyId;
      if (hasGovernedFareTerms(config) || basedOnPolicyId) await requirePermission(request, "admin.feature_flags");
      if (basedOnPolicyId) {
        const active = await tx.drivePolicy.findFirst({
          where: { region: env.REGION, status: "APPROVED", effectiveFrom: { lte: new Date() } },
          orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }],
          select: { id: true },
        });
        if (active?.id !== basedOnPolicyId) throw new AppError("CONFLICT", "The regional policy changed after this proposal was made.", 409);
      }
      await tx.drivePolicy.update({ where: { id }, data: { status: "APPROVED", approvedByUserId: auth.userId, approvedAt: new Date() } });
      await tx.auditLog.create({ data: { actorUserId: auth.userId, action: "drive.policy.approved", resourceType: "DrivePolicy", resourceId: id } }); return { approved: true };
    } });
  });
}
