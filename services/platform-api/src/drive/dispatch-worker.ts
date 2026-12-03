import { db } from '@bazaara/db';
import { assignNearestDriver, DRIVE_PRICING_RULE_VERSION } from './service.js';
import { driveTransaction } from './transactions.js';
import { recordOfferNonAcceptance } from './offer-policy.js';

export async function expireDriveOffers(input: { driverUserId?: string; limit?: number; now?: Date } = {}) {
  const now = input.now ?? new Date();
  const offers = await db.driveDispatchOffer.findMany({ where: { driverUserId: input.driverUserId, status: 'OFFERED', expiresAt: { lte: now } }, select: { id: true, rideId: true, driverUserId: true }, orderBy: { expiresAt: 'asc' }, take: Math.min(100, Math.max(1, input.limit ?? 50)) });
  const rides = new Set<string>();
  for (const offer of offers) {
    const changed = await driveTransaction(async tx => {
      const update = await tx.driveDispatchOffer.updateMany({ where: { id: offer.id, status: 'OFFERED', expiresAt: { lte: now } }, data: { status: 'EXPIRED', respondedAt: now } });
      if (update.count) {
        await tx.driveRideEvent.create({ data: { rideId: offer.rideId, type: 'DISPATCH_OFFER_EXPIRED', payload: { driverUserId: offer.driverUserId } } });
        await recordOfferNonAcceptance(tx, offer.id, now);
      }
      return update.count;
    });
    if (changed) rides.add(offer.rideId);
  }
  return [...rides];
}

export async function runDriveDispatchPass(input: { limit?: number; onRideError?: () => void } = {}) {
  const limit = Math.min(100, Math.max(1, input.limit ?? 25)), now = new Date();
  const expiredRides = await expireDriveOffers({ limit });
  const rides = await db.driveRide.findMany({ where: {
    status: { in: ['MATCHING', 'REQUESTED'] }, driverUserId: null, quote: { pricingRuleVersion: DRIVE_PRICING_RULE_VERSION },
    OR: [{ scheduledFor: null }, { scheduledFor: { lte: new Date(now.getTime() + 20 * 60000) } }],
    dispatchOffers: { none: { status: 'OFFERED', expiresAt: { gt: now } } },
  }, orderBy: [{ matchingAttempt: 'asc' }, { riderPlusPriority: 'desc' }, { createdAt: 'asc' }], take: limit, select: { id: true } });
  let offered = 0, failed = 0;
  for (const ride of rides) {
    try { if (await assignNearestDriver(ride.id)) offered++; }
    catch {
      failed++;
      input.onRideError?.();
      // Avoid filling the trip timeline while a dependency is unavailable.
      await driveTransaction(async tx => {
        const recent = await tx.driveRideEvent.findFirst({ where: { rideId: ride.id, type: 'DISPATCH_ERROR',
          createdAt: { gte: new Date(+now - 60_000) } }, select: { id: true } });
        if (!recent) await tx.driveRideEvent.create({ data: { rideId: ride.id, type: 'DISPATCH_ERROR' } });
      }).catch(() => { /* the worker log remains available during a database outage */ });
    }
  }
  return { examined: rides.length, expiredRides: expiredRides.length, offered, failed };
}

export function startDriveDispatchWorker(input: { intervalMs?: number; log?: { warn: (...args: any[]) => void } } = {}) {
  let stopped = false, running = false;
  const tick = async () => {
    if (stopped || running) return; running = true;
    try { await runDriveDispatchPass({ onRideError: () => input.log?.warn('Drive matching will retry this ride') }); }
    catch { input.log?.warn('Drive dispatch pass will retry'); }
    finally { running = false; }
  };
  const timer = setInterval(() => void tick(), Math.max(1000, input.intervalMs ?? 5000)); timer.unref();
  void tick();
  return () => { stopped = true; clearInterval(timer); };
}
