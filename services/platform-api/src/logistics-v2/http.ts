import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { LogisticsEngine, LogisticsError, type Actor, type Doc } from './engine.js';
const id = z.string().trim().min(1).max(180),
  ref = z.string().trim().min(3).max(300),
  minor = z.number().int().min(0).max(1e12),
  vehicle = z.enum(['BIKE', 'CAR', 'VAN', 'TRUCK']);
const point = z
    .object({
      label: ref,
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
    })
    .strict(),
  order = z.object({ orderId: id });
const rate = z
  .object({
    base: minor,
    minimum: minor,
    perKm: minor,
    perKg: minor,
    capacity: z.number().int().positive().max(40000000),
  })
  .strict();
export const schemas: Record<string, z.ZodType<any>> = {
  quote: z.object({ sourceId: id, vehicle, premiumPackaging: z.boolean().default(false) }).strict(),
  'place-order': z
    .object({
      quoteId: id,
      payPin: z
        .string()
        .regex(/^\d{6}$/)
        .optional(),
    })
    .strict(),
  'assign-staff': z.object({ id, zones: z.array(id).max(50) }).strict(),
  'configure-zone': z
    .object({
      id,
      name: ref,
      active: z.boolean(),
      readiness: z
        .object({
          wallet: ref.nullable(),
          insurance: ref.nullable(),
          packaging: ref.nullable(),
          support: ref.nullable(),
          legal: ref.nullable(),
          couriers: ref.nullable(),
        })
        .strict(),
      rates: z.partialRecord(vehicle, rate),
      insuranceBps: z.number().int().min(0).max(10000).nullable(),
      insuredLimit: minor.nullable(),
      offerSeconds: z.number().int().positive().max(86400).nullable(),
      codeMinutes: z.number().int().positive().max(10080).nullable(),
      staleSeconds: z.number().int().positive().max(86400).nullable(),
      etaMinutes: z
        .object({
          FOOD: z.number().int().positive().optional(),
          GROCERY: z.number().int().positive().optional(),
          SHOPPING: z.number().int().positive().optional(),
        })
        .strict(),
    })
    .strict(),
  'register-courier': z
    .object({
      id,
      name: ref,
      kind: z.enum(['INTERNAL', 'EXTERNAL']),
      approved: z.boolean(),
      identityVerified: z.boolean(),
      available: z.boolean(),
      partnerApproval: ref.nullable(),
      zones: z.array(id).min(1).max(50),
      vehicle,
      capacity: z.number().int().positive().max(40000000),
      documentsUntil: z.iso.datetime(),
      inspectionDue: z.iso.datetime(),
      workStarted: z.iso.datetime().nullable(),
      restUntil: z.iso.datetime().nullable(),
    })
    .strict(),
  'verify-source': z
    .object({
      origin: z.enum(['FOOD', 'GROCERY', 'SHOPPING']),
      originId: id,
      zoneId: id,
      verificationReference: ref,
      pickup: point,
      dropoff: point,
      distance: z.number().int().positive().max(2000000),
      weight: z.number().int().positive().max(40000000),
      perishable: z.boolean(),
      foodSafety: z.object({ reference: ref, safeUntil: z.iso.datetime() }).strict().nullable(),
    })
    .strict(),
  'bind-insurance': order
    .extend({
      insurance: z
        .object({
          insurer: ref,
          policy: ref,
          evidence: ref,
          from: z.iso.datetime(),
          until: z.iso.datetime(),
          value: minor,
          premium: minor,
          refundable: minor,
          endorsement: ref.nullable(),
        })
        .strict(),
    })
    .strict(),
  match: order.strict(),
  'accept-offer': order.strict(),
  'decline-offer': order.strict(),
  reassign: order.extend({ reason: ref }).strict(),
  'upload-photo': order
    .extend({
      purpose: z.enum(['PACKAGING', 'PICKUP', 'DELIVERY']),
      mime: z.enum(['image/png', 'image/jpeg']),
      base64: z
        .string()
        .min(40)
        .max(7000000)
        .regex(/^[A-Za-z0-9+/]+={0,2}$/),
    })
    .strict(),
  qa: order
    .extend({ stage: z.union([z.literal(1), z.literal(2)]), passed: z.boolean(), evidenceId: id })
    .strict(),
  'verify-pickup': order.extend({ code: z.string().regex(/^\d{6}$/), evidenceId: id }).strict(),
  'verify-delivery': order.extend({ code: z.string().regex(/^\d{6}$/), evidenceId: id }).strict(),
  'start-transit': order.strict(),
  settle: order.strict(),
  'initiate-refund': order.strict(),
  'cancel-request': order.extend({ reason: ref }).strict(),
  'open-dispute': order.extend({ reason: ref }).strict(),
  'approve-cancellation': order.extend({ delivery: minor, premium: minor, reason: ref }).strict(),
  'delay-credit': order.extend({ cause: z.enum(['COURIER', 'PACKAGING']), evidence: ref }).strict(),
  'review-code': order.extend({ purpose: z.enum(['PICKUP', 'DELIVERY']), reason: ref }).strict(),
  location: order
    .extend({
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      accuracy: z.number().min(0).max(10000),
    })
    .strict(),
};
export async function registerHttp(
  app: FastifyInstance,
  opt: {
    engine: LogisticsEngine;
    actor: (r: FastifyRequest) => Promise<Actor>;
    verifyPin: (a: Actor, pin?: string) => Promise<void>;
    verifySource: (a: Actor, i: Record<string, any>) => Promise<Doc>;
    simulation?: boolean;
  },
) {
  app.get('/v2/logistics/capabilities', async () => ({
    enabled: true,
    simulation: Boolean(opt.simulation),
    commissionBps: 1000,
    currency: 'NGN',
    paymentRail: opt.simulation ? 'SIMULATED_WALLET' : 'BAZAARA_WALLET',
  }));
  app.get('/v2/logistics/workspace', async (r, reply) => {
    reply.header('cache-control', 'no-store');
    return opt.engine.workspace(await opt.actor(r));
  });
  app.get('/v2/logistics/orders/:id', async (r, reply) => {
    reply.header('cache-control', 'no-store');
    return opt.engine.detail(await opt.actor(r), id.parse((r.params as { id: string }).id));
  });
  app.get('/v2/logistics/orders/:id/codes', async (r, reply) => {
    reply.header('cache-control', 'no-store');
    return opt.engine.codes(await opt.actor(r), id.parse((r.params as { id: string }).id));
  });
  app.get('/v2/logistics/evidence/:id', async (r, reply) => {
    const e = await opt.engine.photo(await opt.actor(r), id.parse((r.params as { id: string }).id));
    return reply
      .header('cache-control', 'private, no-store')
      .header('x-content-type-options', 'nosniff')
      .type(e.mime)
      .send(Buffer.from(e.base64, 'base64'));
  });
  app.post('/v2/logistics/commands/:command', { bodyLimit: 7 * 1024 * 1024 }, async (r, reply) => {
    const a = await opt.actor(r),
      name = (r.params as { command: string }).command,
      schema = Object.hasOwn(schemas, name) ? schemas[name] : undefined;
    if (!schema) throw new LogisticsError('UNKNOWN_COMMAND', 'Unknown Logistics command', 400);
    let i = schema.parse(r.body) as Record<string, any>;
    if (name === 'place-order') {
      await opt.verifyPin(a, i.payPin);
      delete i.payPin;
    }
    if (name === 'verify-source') i = await opt.verifySource(a, i);
    const result = await opt.engine.command(a, name, String(r.headers['idempotency-key'] ?? ''), i);
    return reply
      .code(result.status)
      .header('cache-control', 'no-store')
      .header('x-idempotent-replay', String(result.replayed))
      .send(result.body);
  });
}
