import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { db, Prisma, type DriveVoiceCall } from '@bazaara/db';
import { requireAuth } from '../auth.js';
import { AppError } from '../errors.js';
import { driveTransaction } from './transactions.js';
import { distanceMeters, TERMINAL } from './domain.js';
import { placeMaskedCall, terminateMaskedCall, validVoiceWebhook, VOICE_TERMINAL, voiceAvailable } from './voice-provider.js';
const activeCall = (status: string) => !VOICE_TERMINAL.includes(status);
const view = (call: DriveVoiceCall) => ({ id: call.id, status: call.endRequested && activeCall(call.status) ? 'ENDING' : call.status, createdAt: call.createdAt.toISOString(), endedAt: call.endedAt?.toISOString() ?? null });
const params = z.object({ id: z.string().min(1).max(120) });

async function context(tx: Prisma.TransactionClient, id: string, userId: string) {
  const ride = await tx.driveRide.findUnique({ where: { id }, include: { quote: true } });
  if (!ride || ![ride.riderUserId, ride.driverUserId].includes(userId)) throw new AppError('NOT_FOUND', 'Ride not found', 404);
  const active = !TERMINAL.includes(ride.status) && Boolean(ride.driverUserId);
  const driver = ride.driverUserId ? await tx.driveDriverProfile.findUnique({ where: { userId: ride.driverUserId } }) : null;
  const pickup = z.object({ latitude: z.number(), longitude: z.number() }).safeParse(ride.quote.pickup);
  const fresh = !driver?.locationMocked && driver?.lastLocationAt && Date.now() - driver.lastLocationAt.getTime() <= 30000 && driver.lastLocationAt.getTime() <= Date.now() + 5000;
  const nearby = fresh && driver?.currentLatitude != null && driver.currentLongitude != null && pickup.success && distanceMeters(pickup.data, { latitude: driver.currentLatitude, longitude: driver.currentLongitude }) <= 1000;
  const users = [ride.riderUserId, ride.driverUserId].filter((x): x is string => Boolean(x));
  const phones = await tx.userPhone.findMany({ where: { userId: { in: users }, isPrimary: true, verifiedAt: { not: null } }, select: { userId: true, e164: true } });
  const initiator = phones.find(p => p.userId === userId)?.e164;
  const recipient = phones.find(p => p.userId !== userId)?.e164;
  const verified = Boolean(initiator && recipient && initiator !== recipient);
  return { active, allowed: active && Boolean(nearby || ride.status === 'IN_PROGRESS') && verified && voiceAvailable(), initiator, recipient,
    reason: !active ? 'NO_ACTIVE_ASSIGNED_TRIP' : !voiceAvailable() ? 'PROVIDER_NOT_CONFIGURED' : !verified ? 'VERIFIED_PHONES_REQUIRED' : !nearby && ride.status !== 'IN_PROGRESS' ? 'DRIVER_NOT_CLOSE_ENOUGH' : null };
}
export async function stopTripVoice(rideId: string) {
  await db.driveVoiceCall.updateMany({ where: { rideId, status: { notIn: VOICE_TERMINAL } }, data: { endRequested: true } });
  const calls = await db.driveVoiceCall.findMany({ where: { rideId, endRequested: true, providerCallId: { not: null }, status: { notIn: VOICE_TERMINAL } } });
  for (const call of calls) {
    try {
      const result = await terminateMaskedCall(call.providerCallId!);
      await db.driveVoiceCall.updateMany({ where: { id: call.id, status: { notIn: VOICE_TERMINAL } }, data: { status: result.status, endedAt: new Date() } });
    } catch { /* End remains pending; the worker retries. No duplicate call creation. */ }
  }
}

export async function driveVoiceRoutes(app: FastifyInstance) {
  app.get('/v1/drive/rides/:id/communication', async (request, reply) => {
    const auth = await requireAuth(request); const { id } = params.parse(request.params);
    const ctx = await db.$transaction(tx => context(tx, id, auth.userId));
    const calls = await db.driveVoiceCall.findMany({ where: { rideId: id, initiatorUserId: auth.userId }, orderBy: { createdAt: 'desc' }, take: 5 });
    const pending = await db.driveVoiceCall.count({ where: { rideId: id, status: { notIn: VOICE_TERMINAL } } });
    reply.header('cache-control', 'no-store');
    return { chatAllowed: ctx.active, callAllowed: ctx.allowed && !pending, maskedCalling: true, reason: pending ? 'CALL_PENDING' : ctx.reason, calls: calls.map(view) };
  });
  app.post('/v1/drive/rides/:id/voice', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (request, reply) => {
    const auth = await requireAuth(request); const { id } = params.parse(request.params);
    z.object({ consent: z.literal(true) }).strict().parse(request.body);
    const key = z.string().trim().min(8).max(160).parse(request.headers['idempotency-key']);
    const reservation = await driveTransaction(async tx => {
      const ctx = await context(tx, id, auth.userId);
      const prior = await tx.driveVoiceCall.findUnique({ where: { initiatorUserId_rideId_idempotencyKey: { initiatorUserId: auth.userId, rideId: id, idempotencyKey: key } } });
      if (prior) return { call: prior, replay: true, ctx };
      if (!ctx.allowed) throw new AppError('CONFLICT', ctx.reason ?? 'Calling is unavailable', 409);
      if (await tx.driveVoiceCall.count({ where: { rideId: id, status: { notIn: VOICE_TERMINAL } } })) throw new AppError('CONFLICT', 'A call is already active or awaiting provider confirmation', 409);
      const call = await tx.driveVoiceCall.create({ data: { rideId: id, initiatorUserId: auth.userId, idempotencyKey: key } });
      return { call, replay: false, ctx };
    });
    if (!reservation.replay) {
      try {
        const result = await placeMaskedCall(reservation.call.id, reservation.ctx.initiator!, reservation.ctx.recipient!);
        await db.driveVoiceCall.updateMany({ where: { id: reservation.call.id, OR: [{ providerCallId: null }, { providerCallId: result.sid }] }, data: { providerCallId: result.sid } });
        // A signed callback can arrive before the create response. Never regress it.
        await db.driveVoiceCall.updateMany({ where: { id: reservation.call.id, lastSequence: -1, status: 'SUBMITTING' }, data: { status: result.status, endedAt: VOICE_TERMINAL.includes(result.status) ? new Date() : null } });
      } catch {
        // A timeout may mean the call was placed. Replaying this key must never dial again.
        await db.driveVoiceCall.updateMany({ where: { id: reservation.call.id, status: 'SUBMITTING', lastSequence: -1 }, data: { status: 'UNKNOWN' } });
      }
      const ride = await db.driveRide.findUnique({ where: { id }, select: { status: true } });
      const call = await db.driveVoiceCall.findUniqueOrThrow({ where: { id: reservation.call.id } });
      if (call.endRequested || !ride || TERMINAL.includes(ride.status)) await stopTripVoice(id);
    }
    reply.header('cache-control', 'no-store');
    return reply.code(reservation.replay ? 200 : 202).send({ call: view(await db.driveVoiceCall.findUniqueOrThrow({ where: { id: reservation.call.id } })) });
  });
  app.post('/v1/drive/rides/:id/voice/end', async request => {
    const auth = await requireAuth(request); const { id } = params.parse(request.params);
    await db.$transaction(tx => context(tx, id, auth.userId)); await stopTripVoice(id);
    return { requested: true };
  });
  app.post('/v1/drive/voice/callback/:id', async (request, reply) => {
    const { id } = params.parse(request.params);
    const fields = z.record(z.string(), z.string()).parse(request.body);
    const signature = request.headers['x-twilio-signature'];
    if (typeof signature !== 'string' || !validVoiceWebhook(id, signature, fields)) throw new AppError('FORBIDDEN', 'Invalid call callback signature', 403);
    const body = z.object({ CallSid: z.string().regex(/^CA[a-f0-9]{32}$/i), CallStatus: z.enum(['queued', 'initiated', 'ringing', 'in-progress', 'completed', 'busy', 'failed', 'no-answer', 'canceled']), SequenceNumber: z.coerce.number().int().min(0).max(100000) }).parse(fields);
    const changed = await db.driveVoiceCall.updateMany({ where: { id, lastSequence: { lt: body.SequenceNumber }, status: { notIn: VOICE_TERMINAL }, OR: [{ providerCallId: null }, { providerCallId: body.CallSid }] }, data: { providerCallId: body.CallSid, status: body.CallStatus, lastSequence: body.SequenceNumber, endedAt: VOICE_TERMINAL.includes(body.CallStatus) ? new Date() : null } });
    if (changed.count) {
      const call = await db.driveVoiceCall.findUniqueOrThrow({ where: { id }, include: { ride: { select: { status: true } } } });
      if (activeCall(call.status) && (call.endRequested || TERMINAL.includes(call.ride.status))) await stopTripVoice(call.rideId);
    }
    return reply.code(204).send();
  });
  let working = false;
  const cleanup = async () => {
    if (working || !voiceAvailable()) return; working = true;
    try {
      const calls = await db.driveVoiceCall.findMany({ where: { status: { notIn: VOICE_TERMINAL }, OR: [{ endRequested: true }, { ride: { status: { in: ['CANCELLED', 'COMPLETED'] } } }, { createdAt: { lt: new Date(Date.now() - 1800000) } }] }, select: { rideId: true }, distinct: ['rideId'], take: 50 });
      for (const call of calls) await stopTripVoice(call.rideId);
    } catch { app.log.warn('Drive call cleanup will retry'); } finally { working = false; }
  };
  const timer = setInterval(() => void cleanup(), 30000); timer.unref();
  app.addHook('onClose', async () => { clearInterval(timer); });
}
