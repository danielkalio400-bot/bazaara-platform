import {riderCancellationBenefit} from './rider-plus-service.js';
import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import type { DriveRide, Prisma } from '@bazaara/db';
import { env } from '../config.js';
import { AppError } from '../errors.js';
import { queueNotificationTx } from '../notifications/service.js';
import { basisPoints, minorNumber, TERMINAL } from './domain.js';
import { cancellationLocked, cancellationLockMessage, cancellationAttempts, wrongCancellationCode } from './cancellation-lockout.js';

export const CANCELLATION_GRACE_MS = 10 * 60_000;
export const CANCELLATION_CODE_TTL_MS = 5 * 60_000;
export const CANCELLATION_CODE_RESEND_MS = 60_000;
export const CANCELLATION_BPS = 2000;
export const CANCELLATION_REASONS = {
  RIDER: {
    PLANS_CHANGED: 'Plans changed', BOOKED_BY_MISTAKE: 'Booked by mistake', WRONG_PICKUP: 'Pickup location is wrong',
    DRIVER_DELAY: 'Driver is taking too long', DRIVER_REQUEST: 'Driver asked me to cancel', VEHICLE_MISMATCH: "Vehicle or plate doesn't match", UNSAFE: 'I feel unsafe', OTHER: 'Other reason',
  },
  DRIVER: {
    VEHICLE_PROBLEM: 'Vehicle problem', PICKUP_INACCESSIBLE: "Can't reach pickup location", RIDER_UNREACHABLE: "Can't contact rider", RIDER_REQUEST: 'Rider asked me to cancel',
    TOO_MANY_PASSENGERS: 'Too many passengers', UNSAFE: 'Unsafe pickup or rider behaviour', EMERGENCY: 'Personal emergency', OTHER: 'Other reason',
  },
} as const;
export type CancellationRole = keyof typeof CANCELLATION_REASONS;
type CancellableRide = DriveRide & { quote: { totalMinor: bigint; currency: string }; fareHold?: { legacy: boolean; captureTiming?: string } | null };

export function cancellationReview(ride: Pick<CancellableRide, 'riderUserId' | 'driverUserId' | 'createdAt' | 'acceptedAt' | 'quote' | 'fareHold'>, userId: string, now = new Date()) {
  const role: CancellationRole = ride.riderUserId === userId ? 'RIDER' : 'DRIVER';
  if (role === 'DRIVER' && ride.driverUserId !== userId) throw new AppError('NOT_FOUND', 'Ride not found', 404);
  const startsAt = role === 'RIDER' && ride.fareHold?.captureTiming !== 'DRIVER_ACCEPTANCE' ? ride.createdAt : ride.acceptedAt;
  const graceEndsAt = startsAt ? new Date(+startsAt + CANCELLATION_GRACE_MS) : null;
  const feeBps = !ride.fareHold?.legacy && graceEndsAt && +now >= +graceEndsAt ? CANCELLATION_BPS : 0;
  const feeMinor = basisPoints(ride.quote.totalMinor, feeBps);
  return { role, serverTime: now.toISOString(), startsAt: startsAt?.toISOString() ?? null, graceEndsAt: graceEndsAt?.toISOString() ?? null,
    graceMinutes: 10, feeBps, feeMinor: minorNumber(feeMinor), fareMinor: minorNumber(ride.quote.totalMinor), currency: ride.quote.currency,
    riderReturnedMinor: minorNumber(role === 'RIDER' ? ride.quote.totalMinor - feeMinor : ride.quote.totalMinor),
    legacy: Boolean(ride.fareHold?.legacy), driverAssessment: role === 'DRIVER' && feeMinor > 0n, codeRequired: true, codeDelivery: 'APP_NOTIFICATION',
    reasons: Object.entries(CANCELLATION_REASONS[role]).map(([code, label]) => ({ code, label })) };
}

function encodeCode(code: string, nonce: string, rideId: string, userId: string) {
  const secret = env.DRIVE_PIN_ENCRYPTION_KEY;
  if (!secret || secret.length < 32) throw new AppError('CONFIGURATION_REQUIRED', 'The persistent Drive PIN key must be configured', 503);
  return createHmac('sha256', secret).update(['drive-cancellation', rideId, userId, nonce, code].join(':')).digest('hex');
}
export function cancellationCodeMatches(code: string, row: { nonce: string; rideId: string; userId: string; codeHash: string }) {
  if (!/^\d{6}$/.test(code) || !/^[a-f0-9]{64}$/.test(row.codeHash)) return false;
  return timingSafeEqual(Buffer.from(encodeCode(code, row.nonce, row.rideId, row.userId), 'hex'), Buffer.from(row.codeHash, 'hex'));
}

export async function clearCancellationNotifications(tx: Prisma.TransactionClient, rideId: string, userId?: string) {
  const rows = await tx.driveCancellationChallenge.findMany({ where: { rideId, ...(userId ? { userId } : {}) }, select: { notificationId: true } });
  const ids = rows.flatMap(r => r.notificationId ? [r.notificationId] : []);
  if (ids.length) {
    await tx.notification.updateMany({ where: { id: { in: ids } }, data: { body: 'This cancellation code is no longer valid.', readAt: new Date() } });
    await tx.notificationDelivery.updateMany({ where: { notificationId: { in: ids }, status: { in: ['PENDING', 'FAILED'] } }, data: { status: 'SUPPRESSED', destination: null } });
  }
}

export async function requestCancellationCode(tx: Prisma.TransactionClient, ride: CancellableRide, userId: string, input: { reasonCode: string; reason?: string; expectedFeeMinor: number }) {
  if (TERMINAL.includes(ride.status)) throw new AppError('CONFLICT', 'This ride has ended', 409);
  const review = await riderCancellationBenefit(tx,ride,userId,cancellationReview(ride, userId));
  const reasons = CANCELLATION_REASONS[review.role] as Record<string, string>;
  if (!reasons[input.reasonCode]) throw new AppError('BAD_REQUEST', 'Choose a cancellation reason for your role', 400);
  const reason = input.reasonCode === 'OTHER' ? input.reason?.trim() : reasons[input.reasonCode];
  if (!reason || reason.length < 3 || reason.length > 500) throw new AppError('BAD_REQUEST', 'Describe the cancellation reason in 3 to 500 characters', 400);
  if (review.feeMinor !== input.expectedFeeMinor) throw new AppError('CONFLICT', 'The breaking fee changed. Review the updated amount before requesting a code.', 409);
  const previous = await tx.driveCancellationChallenge.findUnique({ where: { rideId_userId: { rideId: ride.id, userId } } });
  if (previous && cancellationLocked(previous))
    throw new AppError('CONFLICT', cancellationLockMessage(previous), 423);
  if (previous && !previous.usedAt && +previous.expiresAt > Date.now() && previous.feeMinor === BigInt(review.feeMinor) && previous.reasonCode === input.reasonCode && previous.reason === reason && Date.now() - +previous.updatedAt < CANCELLATION_CODE_RESEND_MS)
    throw new AppError('CONFLICT', 'Wait 60 seconds before requesting another cancellation code', 429);
  await clearCancellationNotifications(tx, ride.id, userId);
  let code = String(randomInt(100000, 1000000));
  while (previous && cancellationCodeMatches(code, previous)) code = String(randomInt(100000, 1000000));
  const nonce = randomBytes(16).toString('hex'), expiresAt = new Date(Date.now() + CANCELLATION_CODE_TTL_MS);
  const values = { role: review.role, codeHash: encodeCode(code, nonce, ride.id, userId), nonce, expiresAt, reasonCode: input.reasonCode, reason, feeMinor: BigInt(review.feeMinor), attempts: previous ? cancellationAttempts(previous) : 0, lockLevel: previous?.lockLevel ?? 0, lockedUntil: null, usedAt: null };
  const challenge = await tx.driveCancellationChallenge.upsert({ where: { rideId_userId: { rideId: ride.id, userId } }, create: { rideId: ride.id, userId, ...values }, update: values });
  const notification = await queueNotificationTx(tx, { userId, category: 'DRIVE_CANCELLATION_CODE', title: 'Cancellation code', body: `Your cancellation code is ${code}. It expires in 5 minutes. Use it only to confirm this cancellation.`, resourceType: 'DriveCancellation', resourceId: challenge.id, mandatory: true, channels: ['IN_APP', 'PUSH'] });
  await tx.driveCancellationChallenge.update({ where: { id: challenge.id }, data: { notificationId: notification.id } });
  // The command response, ride events and audit logs never contain the code.
  return { challengeId: challenge.id, expiresAt: expiresAt.toISOString(), resendAt: new Date(Date.now() + CANCELLATION_CODE_RESEND_MS).toISOString(), delivery: 'APP_NOTIFICATION', review };
}

export async function verifyCancellationCode(tx: Prisma.TransactionClient, ride: CancellableRide, userId: string, input: { challengeId?: string; cancellationCode?: string }) {
  const row = input.challengeId ? await tx.driveCancellationChallenge.findFirst({ where: { id: input.challengeId, rideId: ride.id, userId } }) : null;
  if (!row || row.usedAt) return { failure: { error: 'Request a cancellation code in your app notifications first.', status: 403 } } as const;
  if (cancellationLocked(row)) return { failure: { error: cancellationLockMessage(row), status: 423 } } as const;
  if (+row.expiresAt <= Date.now()) return { failure: { error: 'Cancellation code expired. Request a new code.', status: 409 } } as const;
  const review = await riderCancellationBenefit(tx,ride,userId,cancellationReview(ride, userId));
  if (row.role !== review.role || row.feeMinor !== BigInt(review.feeMinor)) return { failure: { error: 'The breaking fee changed. Review it and request a new cancellation code.', status: 409 } } as const;
  if (!input.cancellationCode || !cancellationCodeMatches(input.cancellationCode, row)) {
    const lock = wrongCancellationCode(row);
    const updated = await tx.driveCancellationChallenge.update({ where: { id: row.id }, data: lock });
    return { failure: { error: cancellationLocked(updated) ? cancellationLockMessage(updated) : `Incorrect cancellation code. ${3-updated.attempts} attempt(s) remaining.`, status: cancellationLocked(updated) ? 423 : 403 } } as const;
  }
  await tx.driveCancellationChallenge.update({ where: { id: row.id }, data: { usedAt: new Date(), attempts: 0, lockLevel: 0, lockedUntil: null } });
  return { review, reason: row.reason, reasonCode: row.reasonCode };
}
