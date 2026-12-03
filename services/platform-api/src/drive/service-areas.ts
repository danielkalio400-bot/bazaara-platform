import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { db, Prisma } from '@bazaara/db';
import { requirePermission } from '../authorization.js';
import { env } from '../config.js';
import { AppError } from '../errors.js';
import { CLASSES, distanceMeters } from './domain.js';
import { approvedRegionalPolicy } from './policy.js';
import { driveReadiness } from './readiness.js';
import { driveCommand } from './finance.js';

const markets = ['NG', 'GH'] as const;
type Market = typeof markets[number];
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const areaSchema = z.object({
  id: z.string().uuid(),
  state: z.string().trim().min(2).max(100),
  city: z.string().trim().min(2).max(100),
  name: z.string().trim().min(2).max(100),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  radiusMeters: z.number().int().min(100).max(60_000),
  categories: z.array(z.enum(CLASSES)).min(1).max(5).refine(values => new Set(values).size === values.length),
  enabled: z.boolean(),
  hours: z.object({ opens: clock, closes: clock }).strict().refine(hours => hours.opens !== hours.closes).nullable(),
  restrictedUntil: z.string().datetime().nullable(),
  notice: z.string().trim().max(300),
}).strict();
type Area = z.infer<typeof areaSchema>;
type Point = { latitude: number; longitude: number };
const savedSchema = z.array(areaSchema).max(200);
type Store = Pick<Prisma.TransactionClient, 'regionalConfig'>;
const configKey = (market: string) => ({ region_vertical: { region: market, vertical: 'drive' } });

function storedAreas(rules: unknown) {
  if (!rules || typeof rules !== 'object' || !('serviceAreas' in rules)) return null;
  const parsed = savedSchema.safeParse(rules.serviceAreas);
  if (!parsed.success) throw new AppError('CONFIGURATION_REQUIRED', 'Drive service areas need Operations review.', 503);
  return parsed.data;
}

export async function readServiceAreas(store: Store, market: string) {
  const rules = (await store.regionalConfig.findUnique({ where: configKey(market), select: { rules: true } }))?.rules;
  return rules && typeof rules === 'object' && 'serviceAreasEnforced' in rules && rules.serviceAreasEnforced === true
    ? storedAreas(rules) ?? [] : null;
}

export function areaAvailability(areas: Area[] | null, market: string, point: Point, category: string, at: Date) {
  if (areas === null) return { allowed: true, message: null };
  const nearby = areas.filter(area => distanceMeters(point, area) <= area.radiusMeters);
  if (!nearby.length) return { allowed: false, message: 'This pickup is outside the configured Drive service areas.' };
  const supported = nearby.filter(area => area.categories.some(value => value === category));
  if (!supported.length) return { allowed: false, message: 'This ride category is unavailable at your pickup.' };
  const active = supported.filter(area => area.enabled && (!area.restrictedUntil || Date.parse(area.restrictedUntil) <= +at));
  if (!active.length) return { allowed: false, message: supported.find(area => area.notice)?.notice || 'This service area is temporarily closed.' };
  const localClock = new Date(+at + (market === 'NG' ? 3_600_000 : 0)).toISOString().slice(11, 16);
  const open = active.some(({ hours }) => !hours || (hours.opens < hours.closes
    ? localClock >= hours.opens && localClock < hours.closes
    : localClock >= hours.opens || localClock < hours.closes));
  return { allowed: open, message: open ? null : 'This pickup is outside local Drive operating hours.' };
}

export function assertServiceArea(areas: Area[] | null, point: Point, category: string, at: Date) {
  const status = areaAvailability(areas, env.REGION, point, category, at);
  if (!status.allowed) throw new AppError('CONFLICT', status.message!, 409);
}

export async function driveServiceAreaRoutes(app: FastifyInstance) {
  const endpoint = '/v1/admin/drive/service-areas';
  app.get(endpoint, async (request, reply) => {
    await requirePermission(request, 'operations.mobility.manage');
    const { market } = z.object({ market: z.enum(markets) }).parse(request.query);
    const [row, changes] = await Promise.all([
      db.regionalConfig.findUnique({ where: configKey(market) }),
      db.auditLog.findMany({ where: { action: 'drive.service_area.saved', metadata: { path: ['market'], equals: market } },
        orderBy: { createdAt: 'desc' }, take: 20, select: { createdAt: true, actorUserId: true, metadata: true } }),
    ]);
    reply.header('Cache-Control', 'private, no-store');
    const rules = row?.rules as { serviceAreasEnforced?: boolean } | null;
    return { market, deploymentMarket: env.REGION, areas: storedAreas(row?.rules) ?? [], enforced: rules?.serviceAreasEnforced === true, revision: row?.updatedAt.toISOString() ?? null, changes };
  });
  app.post(endpoint, async (request, reply) => {
    const actor = await requirePermission(request, 'operations.mobility.manage');
    await requirePermission(request, 'admin.feature_flags');
    const input = z.object({ market: z.enum(markets), area: areaSchema, revision: z.string().datetime().nullable(), reason: z.string().trim().min(10).max(500) }).strict().parse(request.body);
    if (input.area.enabled) {
      if (input.market !== env.REGION || !(await driveReadiness()).bookingAvailable)
        throw new AppError('CONFIGURATION_REQUIRED', 'Enable a zone only on its own deployment after regional booking is ready.', 503);
      const policy = await approvedRegionalPolicy();
      if (input.area.categories.some(category => !policy.config.enabledClasses.includes(category)))
        throw new AppError('CONFLICT','Choose ride categories already approved in the regional tariff.',409);
    }
    const result = await driveCommand({
      actorId: actor.userId, scope: 'drive.service-area.'+input.market, key: String(request.headers['idempotency-key'] ?? ''), payload: input,
      execute: async tx => {
        const row = await tx.regionalConfig.findUnique({ where: configKey(input.market) });
        if ((row?.updatedAt.toISOString() ?? null) !== input.revision)
          throw new AppError('CONFLICT', 'Regional settings changed. Refresh before saving.', 409);
        const areas = storedAreas(row?.rules) ?? [];
        const before = areas.find(area => area.id === input.area.id);
        const after = savedSchema.parse([...areas.filter(area => area.id !== input.area.id), input.area]);
        const previousRules = (row?.rules ?? {}) as Record<string, Prisma.InputJsonValue>;
        const rules = { ...previousRules, serviceAreas: after,
          serviceAreasEnforced: previousRules.serviceAreasEnforced === true || input.area.enabled };
        const saved = await tx.regionalConfig.upsert({ where: configKey(input.market), update: { rules }, create: {
          region: input.market, vertical: 'drive', enabled: false, currency: input.market === 'NG' ? 'NGN' : 'GHS',
          timezone: input.market === 'NG' ? 'Africa/Lagos' : 'Africa/Accra', locale: input.market === 'NG' ? 'en-NG' : 'en-GH', rules,
        } });
        await tx.auditLog.create({ data: { actorUserId: actor.userId, action: 'drive.service_area.saved', resourceType: 'RegionalConfig',
          resourceId: saved.id, requestId: request.id, metadata: { market: input.market, before: before ?? null, after: input.area, reason: input.reason } } });
        return { revision: saved.updatedAt.toISOString() };
      },
    });
    reply.header('Cache-Control', 'private, no-store');
    return result;
  });
}
