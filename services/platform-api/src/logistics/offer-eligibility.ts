import { AppError } from '../errors.js';
export function assertParcelOfferEligible(
  booking: {status: string; fundingStatus: string; assignedCourierUserId: string | null; scheduledFor: Date | null} | null,
  distance: number | null, radius: number, now = Date.now(),
) {
  if (!booking || booking.status !== 'CONFIRMED' || booking.fundingStatus !== 'FUNDED' || booking.assignedCourierUserId) throw new AppError('CONFLICT', 'This delivery is no longer available', 409);
  if (booking.scheduledFor && booking.scheduledFor.getTime() > now + 45 * 60_000) throw new AppError('CONFLICT', 'This delivery is not ready for collection', 409);
  if (distance === null || !Number.isFinite(distance) || distance > radius) throw new AppError('FORBIDDEN', 'Pickup is outside your courier service radius', 403);
}
