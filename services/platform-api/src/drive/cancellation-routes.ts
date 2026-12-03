import {riderCancellationBenefit} from './rider-plus-service.js';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { db } from '@bazaara/db';
import { requireAuth } from '../auth.js';
import { AppError } from '../errors.js';
import { requireDriveDriverScope } from './access.js';
import { TERMINAL } from './domain.js';
import { driveCommand } from './finance.js';
import { cancellationReview, requestCancellationCode } from './cancellation.js';

export async function driveCancellationRoutes(app: FastifyInstance) {
  app.get('/v1/drive/rides/:id/cancellation', async (request, reply) => {
    const auth = await requireAuth(request), { id } = z.object({ id: z.string().min(1).max(120) }).parse(request.params);
    const ride = await db.driveRide.findUnique({ where: { id }, include: { quote: true, fareHold: true } });
    if (!ride || ![ride.riderUserId, ride.driverUserId].includes(auth.userId)) throw new AppError('NOT_FOUND', 'Ride not found', 404);
    if (TERMINAL.includes(ride.status)) throw new AppError('CONFLICT', 'This ride has ended', 409);
    if (ride.riderUserId !== auth.userId) requireDriveDriverScope(auth);
    reply.header('cache-control', 'no-store');
    const challenge = await db.driveCancellationChallenge.findUnique({ where: { rideId_userId: { rideId: id, userId: auth.userId } } });
    return { ...(await riderCancellationBenefit(db as unknown as Parameters<typeof riderCancellationBenefit>[0],ride,auth.userId,cancellationReview(ride, auth.userId))), codeLockedUntil: challenge?.lockedUntil?.toISOString() ?? null };
  });
  app.post('/v1/drive/rides/:id/cancellation-code', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (request, reply) => {
    const auth = await requireAuth(request), { id } = z.object({ id: z.string().min(1).max(120) }).parse(request.params);
    const input = z.object({ reasonCode: z.string().min(1).max(50), reason: z.string().trim().min(3).max(500).optional(), expectedFeeMinor: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER) }).strict().parse(request.body);
    const result = await driveCommand({ actorId: auth.userId, scope: `cancel-code:${id}`, key: request.headers['idempotency-key']?.toString() ?? '', payload: input, execute: async tx => {
      const ride = await tx.driveRide.findUnique({ where: { id }, include: { quote: true, fareHold: true } });
      if (!ride || ![ride.riderUserId, ride.driverUserId].includes(auth.userId)) throw new AppError('NOT_FOUND', 'Ride not found', 404);
      if (ride.riderUserId !== auth.userId) requireDriveDriverScope(auth);
      return requestCancellationCode(tx, ride, auth.userId, input);
    } });
    reply.header('cache-control', 'no-store');
    return reply.code(201).send(result);
  });
  app.get('/v1/drive/notifications', async (request, reply) => {
    const auth = await requireAuth(request);
    const { role } = z.object({ role: z.enum(['RIDER', 'DRIVER']).default('RIDER') }).parse(request.query);
    if (role === 'DRIVER') requireDriveDriverScope(auth);
    const rows = await db.driveCancellationChallenge.findMany({ where: { userId: auth.userId, role, usedAt: null, OR: [{ lockedUntil: null }, { lockedUntil: { lte: new Date() } }], expiresAt: { gt: new Date() }, ride: { status: { notIn: TERMINAL } } }, include: { notification: { select: { id: true, title: true, body: true, createdAt: true } } }, orderBy: { updatedAt: 'desc' }, take: 5 });
    reply.header('cache-control', 'no-store');
    return { notifications: rows.flatMap(row => row.notification ? [{ ...row.notification, category: 'DRIVE_CANCELLATION_CODE', challengeId: row.id, rideId: row.rideId, expiresAt: row.expiresAt.toISOString() }] : []) };
  });
}
