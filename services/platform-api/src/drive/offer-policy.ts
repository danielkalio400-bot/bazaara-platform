import type { FastifyInstance } from "fastify";
import { db, Prisma } from "@bazaara/db";
import { z } from "zod";
import { requireAuth } from "../auth.js";
import { requirePermission } from "../authorization.js";
import { AppError } from "../errors.js";
import { requireDriveDriverScope } from "./access.js";
import { dutyEligible } from "./duty-service.js";
import { driverCanGoOnline } from "./driver-compliance.js";
import { driveTransaction } from "./transactions.js";
import { TERMINAL } from "./domain.js";

const key = "drive.offer-restrictions";
const settings = z.object({
  threshold: z.number().int().min(2).max(100),
  windowMinutes: z.number().int().min(10).max(10_080),
  restrictionMinutes: z.number().int().min(1).max(10_080),
}).strict();
const change = z.object({
  enabled: z.boolean(), rules: settings.nullable(), reason: z.string().trim().min(3).max(500),
  expectedUpdatedAt: z.iso.datetime().nullable(),
}).strict();

export async function recordOfferNonAcceptance(tx: Prisma.TransactionClient, offerId: string, now: Date) {
  const configured = await tx.featureFlag.findUnique({ where: { key } });
  const policy = settings.safeParse(configured?.rules);
  if (!configured?.enabled || !policy.success) return;
  const offer = await tx.driveDispatchOffer.findUnique({
    where: { id: offerId },
    include: { ride: { select: { status: true, driverUserId: true } } },
  });
  if (!offer?.shownAt || offer.shownAt < configured.updatedAt || offer.countedAt ||
      !["MATCHING", "REQUESTED"].includes(offer.ride.status) || offer.ride.driverUserId) return;
  const profile = await tx.driveDriverProfile.findUnique({ where: { userId: offer.driverUserId } });
  if (!profile || profile.availability !== "ONLINE" || !profile.lastLocationAt ||
      +now - +profile.lastLocationAt > 20_000 ||
      !await driverCanGoOnline(tx, profile.id, now) || !await dutyEligible(tx, offer.driverUserId, now)) return;
  if (await tx.driveRide.count({ where: { driverUserId: offer.driverUserId, status: { notIn: TERMINAL } } })) return;

  const rules = policy.data;
  await tx.driveDispatchOffer.update({ where: { id: offer.id }, data: { countedAt: now } });
  const after = new Date(Math.max(+configured.updatedAt, +(profile.offerPolicyResetAt ?? 0), +now - rules.windowMinutes * 60_000));
  const count = await tx.driveDispatchOffer.count({ where: { driverUserId: offer.driverUserId, countedAt: { gt: after } } });
  if (count < rules.threshold) return;
  const until = new Date(+now + rules.restrictionMinutes * 60_000);
  await tx.driveDriverProfile.update({
    where: { id: profile.id },
    data: { offerRestrictedUntil: until, offerPolicyResetAt: now, availability: "OFFLINE" },
  });
  await tx.auditLog.create({ data: {
    action: "drive.offer_policy.restricted", resourceType: "DriveDriverProfile", resourceId: profile.id,
    metadata: { driverUserId: offer.driverUserId, offerId, count, until: until.toISOString() },
  } });
}

export async function driveOfferPolicyRoutes(app: FastifyInstance) {
  const base = "/v1/admin/drive/offer-policy";
  app.get(base, async (request, reply) => {
    await requirePermission(request, "admin.feature_flags");
    const row = await db.featureFlag.findUnique({ where: { key } });
    const rules = settings.safeParse(row?.rules);
    reply.header("Cache-Control", "private, no-store");
    return { enabled: Boolean(row?.enabled && rules.success), rules: rules.success ? rules.data : null, updatedAt: row?.updatedAt ?? null };
  });
  app.put(base, async request => {
    const actor = await requirePermission(request, "admin.feature_flags");
    const input = change.parse(request.body);
    if (input.enabled && !input.rules) throw new AppError("BAD_REQUEST", "Set the threshold, window and restriction duration first.", 400);
    return driveTransaction(async tx => {
      const current = await tx.featureFlag.findUnique({ where: { key } });
      if ((current?.updatedAt.toISOString() ?? null) !== input.expectedUpdatedAt) {
        throw new AppError("CONFLICT", "Offer policy changed. Refresh before saving.", 409);
      }
      const data = { enabled: input.enabled, rules: input.rules ?? Prisma.DbNull };
      const flag = await tx.featureFlag.upsert({ where: { key }, update: data, create: { key, ...data } });
      await tx.auditLog.create({ data: {
        actorUserId: actor.userId, action: "admin.drive.offer_policy.updated", resourceType: "FeatureFlag", resourceId: key,
        requestId: request.id, metadata: { enabled: input.enabled, rules: input.rules, reason: input.reason },
      } });
      return { enabled: flag.enabled, rules: input.rules, updatedAt: flag.updatedAt };
    });
  });
  app.post(base + "/:userId/restore", async request => {
    const actor = await requirePermission(request, "operations.mobility.manage");
    const { userId } = z.object({ userId: z.string().min(1).max(160) }).parse(request.params);
    const { reason } = z.object({ reason: z.string().trim().min(3).max(500) }).strict().parse(request.body);
    return driveTransaction(async tx => {
      const profile = await tx.driveDriverProfile.findUnique({ where: { userId }, select: { id: true, offerRestrictedUntil: true } });
      if (!profile) throw new AppError("NOT_FOUND", "Driver profile not found.", 404);
      if (!profile.offerRestrictedUntil) return { restored: true };
      await tx.driveDriverProfile.update({ where: { id: profile.id }, data: { offerRestrictedUntil: null, offerPolicyResetAt: new Date() } });
      await tx.auditLog.create({ data: {
        actorUserId: actor.userId, action: "drive.offer_policy.restored", resourceType: "DriveDriverProfile",
        resourceId: profile.id, requestId: request.id, metadata: { reason },
      } });
      return { restored: true };
    });
  });
  app.post("/v1/drive/driver/offers/:id/shown", async request => {
    const auth = await requireAuth(request);
    requireDriveDriverScope(auth);
    const { id } = z.object({ id: z.string().min(1).max(160) }).parse(request.params);
    const now = new Date();
    const profile = await db.driveDriverProfile.findUnique({ where: { userId: auth.userId }, select: { id: true, availability: true } });
    if (profile?.availability === "ONLINE" && await driverCanGoOnline(db, profile.id, now) && await dutyEligible(db, auth.userId, now)) {
      await db.driveDispatchOffer.updateMany({ where: {
        id, driverUserId: auth.userId, status: "OFFERED", shownAt: null, expiresAt: { gt: now },
      }, data: { shownAt: now } });
    }
    return { ok: true };
  });
}
