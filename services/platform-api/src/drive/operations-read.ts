import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { db } from '@bazaara/db';
import { requirePermission } from '../authorization.js';
import { audit } from '../audit.js';
import { TERMINAL } from './domain.js';
import { currentDriverDocumentsWhere } from './driver-compliance.js';

export async function driveOperationsReadRoutes(app: FastifyInstance) {
  app.get('/v1/admin/drive/riders', async (request, reply) => {
    const operator = await requirePermission(request, 'operations.mobility.manage');
    const { q } = z.object({ q: z.string().trim().min(2).max(120) }).parse(request.query);
    const candidates = await db.user.findMany({
      where: { deletedAt: null, OR: [{ id: q }, { displayName: { contains: q, mode: 'insensitive' } }] },
      select: { id: true, displayName: true, status: true, verificationLevel: true },
      orderBy: [{ displayName: 'asc' }, { id: 'asc' }], take: 50,
    });
    const riderIds = await db.driveRide.groupBy({
      by: ['riderUserId'], where: { riderUserId: { in: candidates.map(candidate => candidate.id) } }, _count: true,
    });
    const counts = new Map(riderIds.map(row => [row.riderUserId, row._count]));
    const riders = await Promise.all(candidates.filter(user => counts.has(user.id)).slice(0, 20).map(async user => ({
      ...user, rideCount: counts.get(user.id),
      rides: await db.driveRide.findMany({ where: { riderUserId: user.id },
        orderBy: { createdAt: 'desc' }, take: 5, select: { id: true, status: true, createdAt: true, fareFundingStatus: true } }),
    })));
    await audit({ actorUserId: operator.userId, action: 'drive.rider.search', resourceType: 'DriveOperations',
      resourceId: 'rider-directory', requestId: request.id, metadata: { returnedRiders: riders.map(rider => rider.id) } });
    reply.header('Cache-Control', 'private, no-store');
    return { riders };
  });

  app.get('/v1/admin/drive/dispatch', async (request, reply) => {
    await requirePermission(request, 'operations.mobility.manage');
    const { days } = z.object({ days: z.coerce.number().int().min(1).max(90).default(7) }).parse(request.query);
    const now = new Date();
    const since = new Date(+now - days * 86_400_000);
    const [searches, offers, rides, available, pending, verified, vehicles, noDriver, dispatchErrors, assigned] = await Promise.all([
      db.driveRide.findMany({ where: { status: 'MATCHING', driverUserId: null }, orderBy: { createdAt: 'asc' }, take: 50,
        select: { id: true, matchingAttempt: true, createdAt: true, dispatchOffers: {
          orderBy: { createdAt: 'desc' }, take: 1, select: { status: true, expiresAt: true },
        } } }),
      db.driveDispatchOffer.groupBy({ by: ['status'], where: { createdAt: { gte: since } }, _count: true }),
      db.driveRide.groupBy({ by: ['status'], where: { createdAt: { gte: since } }, _count: true }),
      db.driveDriverProfile.count({ where: { approvalStatus: 'APPROVED', availability: 'ONLINE', locationMocked: false,
        lastLocationAt: { gte: new Date(+now - 120_000), lte: now },
        vehicles: { some: { active: true, status: 'APPROVED' } },
        AND: currentDriverDocumentsWhere(now),
      } }),
      db.driveDriverProfile.count({ where: { approvalStatus: 'PENDING' } }),
      db.driveVerificationCase.count({ where: { status: 'APPROVED' } }),
      db.driveVehicle.count({ where: { status: 'APPROVED', active: true } }),
      db.driveRideEvent.count({ where: { type: 'DISPATCH_NO_DRIVER', createdAt: { gte: since } } }),
      db.driveRideEvent.count({ where: { type: 'DISPATCH_ERROR', createdAt: { gte: since } } }),
      db.$queryRaw<{ seconds: number | null; responses: number | null; approvals: number | null; assignments: bigint }[]>`
        SELECT
          (SELECT AVG(EXTRACT(EPOCH FROM ("acceptedAt" - GREATEST("createdAt", COALESCE("scheduledFor" - interval '20 minutes', "createdAt")))))::float8
           FROM "DriveRide" WHERE "acceptedAt" >= ${since} AND "acceptedAt" IS NOT NULL) AS seconds,
          (SELECT AVG(EXTRACT(EPOCH FROM ("respondedAt" - "createdAt")))::float8
           FROM "DriveDispatchOffer" WHERE "createdAt" >= ${since} AND status IN ('ACCEPTED','DECLINED') AND "respondedAt" IS NOT NULL) AS responses,
          (SELECT AVG(EXTRACT(EPOCH FROM ("reviewedAt" - "submittedAt")))::float8
           FROM "DriveVerificationCase" WHERE "reviewedAt" >= ${since} AND status = 'APPROVED' AND "submittedAt" IS NOT NULL) AS approvals,
          (SELECT COUNT(*) FROM "DriveRide" WHERE "acceptedAt" >= ${since}) AS assignments
      `,
    ]);
    const rideCounts = Object.fromEntries(rides.map(row => [row.status, row._count]));
    const offerCounts = Object.fromEntries(offers.map(row => [row.status, row._count]));
    const resolved = (offerCounts.ACCEPTED ?? 0) + (offerCounts.DECLINED ?? 0) + (offerCounts.EXPIRED ?? 0);
    reply.header('Cache-Control', 'private, no-store');
    return {
      days, searches, available, pending, verified, vehicles, noDriver, dispatchErrors, offerCounts, rideCounts,
      totalRides: Object.values(rideCounts).reduce((total, count) => total + count, 0),
      endedWithoutCompletion: TERMINAL.filter(status => status !== 'COMPLETED').reduce((total, status) => total + (rideCounts[status] ?? 0), 0),
      acceptanceRate: resolved ? (offerCounts.ACCEPTED ?? 0) / resolved : null,
      meanMatchingSeconds: assigned[0]?.seconds ?? null, meanResponseSeconds: assigned[0]?.responses ?? null,
      meanApprovalSeconds: assigned[0]?.approvals ?? null, assignments: Number(assigned[0]?.assignments ?? 0n),
    };
  });
}
