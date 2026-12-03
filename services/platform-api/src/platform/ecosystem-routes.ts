import type { FastifyInstance } from "fastify";
import { db } from "@bazaara/db";
import { z } from "zod";
import {
  APPEARANCE_PALETTES, APPEARANCE_PALETTE_IDS, LAUNCH_APP_IDS, NATIVE_ICON_VARIANTS,
  type AppAppearance, type AppBootstrap, type AppearancePalette,
} from "@bazaara/contracts";
import { requirePermission } from "../authorization.js";
import { env } from "../config.js";
import { AppError } from "../errors.js";

const marketSchema = z.enum(["NG", "GH"]);
const appSchema = z.enum(LAUNCH_APP_IDS);
const paletteSchema = z.enum(["inherit", ...APPEARANCE_PALETTE_IDS]);
const adminAppSchema = z.enum(["all", ...LAUNCH_APP_IDS]);
const keySchema = z.object({ market: marketSchema, appId: adminAppSchema });
const changeSchema = z.object({
  palette: paletteSchema,
  startsAt: z.iso.datetime().nullable(),
  endsAt: z.iso.datetime().nullable(),
  version: z.number().int().min(0).max(2_147_483_646),
  iconAssetId:z.uuid().nullable().optional(),
  nativeIconVariant:z.enum(NATIVE_ICON_VARIANTS).optional(),
  reason: z.string().trim().min(3).max(500),
}).strict();
const riderLink = "bazaara-drive://";

function driveDestination(): string {
  if (!env.DRIVE_RIDER_LAUNCH_URL) return riderLink;
  const url = new URL(env.DRIVE_RIDER_LAUNCH_URL);
  if (url.protocol !== "https:" || url.username || url.password) return riderLink;
  return url.href;
}

type AppearanceRow = {
  appId: string; palette: string; iconAssetId?:string|null; nativeIconVariant?:string; startsAt: Date | null; endsAt: Date | null;
};

export function activeAppearance(rows: readonly AppearanceRow[], appId: string, now: Date): AppAppearance {
  const active = (id: string) => rows.find(row => row.appId === id &&
    (!row.startsAt || row.startsAt <= now) && (!row.endsAt || row.endsAt > now));
  const candidate = active(appId);
  const local = candidate?.palette === "inherit" ? undefined : candidate;
  const global = active("all");
  const row = local ?? global;
  if (!row || !Object.hasOwn(APPEARANCE_PALETTES, row.palette)) return null;
  const accent = APPEARANCE_PALETTES[row.palette as AppearancePalette];
  const variant = NATIVE_ICON_VARIANTS.find(item => item === row.nativeIconVariant && item !== "standard");
  return accent || row.iconAssetId || variant ? {
    accent, ...(row.iconAssetId ? {iconAssetId:row.iconAssetId} : {}),
    ...(variant ? {nativeIconVariant:variant} : {}), expiresAt: row.endsAt?.toISOString() ?? null,
  } : null;
}

export async function ecosystemRoutes(app: FastifyInstance) {
  app.get("/v1/ecosystem/apps/:appId", async (request, reply): Promise<AppBootstrap> => {
    const { appId } = z.object({ appId: appSchema }).parse(request.params);
    reply.header("Cache-Control", "no-store");
    let appearance: AppAppearance = null;
    try {
      const rows = await db.appAppearance.findMany({
        where: { market: env.REGION, appId: { in: ["all", appId] } },
        select: { appId: true, palette: true, iconAssetId:true, nativeIconVariant:true, startsAt: true, endsAt: true },
      });
      appearance = activeAppearance(rows, appId, new Date());
      if (appearance?.iconAssetId) {
        const asset = await db.adminRecord.findFirst({where:{id:appearance.iconAssetId,kind:"media",market:env.REGION,publishAt:{lte:new Date()}},select:{id:true}});
        if (!asset) {
          const {iconAssetId: _missing, ...rest} = appearance;
          appearance = rest.accent || rest.nativeIconVariant ? rest : null;
        }
      }
    } catch (error) {
      request.log.warn({ err: error }, "App appearance is unavailable");
      throw new AppError("PROVIDER_UNAVAILABLE", "App appearance is unavailable.", 503);
    }
    return { appearance, drive: { rider: driveDestination(), rideApi: "/v1/drive/rides" } };
  });

  const base = "/v1/admin/appearance/:market/:appId";
  app.get(base, async (request, reply) => {
    await requirePermission(request, "admin.feature_flags");
    const key = keySchema.parse(request.params);
    reply.header("Cache-Control", "private, no-store");
    const setting = await db.appAppearance.findUnique({ where: { market_appId: key } });
    const history = await db.auditLog.findMany({where:{resourceType:"AppAppearance",resourceId:key.market+":"+key.appId,action:"admin.appearance.updated"},orderBy:{createdAt:"desc"},take:25,select:{id:true,createdAt:true,metadata:true}});
    return { history, appearance: setting ?? { ...key, palette: key.appId === "all" ? "standard" : "inherit", startsAt: null, endsAt: null, iconAssetId:null, nativeIconVariant:"standard", version: 0 } };
  });

  app.put(base, async (request, reply) => {
    const actor = await requirePermission(request, "admin.feature_flags");
    const key = keySchema.parse(request.params);
    const validated = changeSchema.safeParse(request.body);
    if (!validated.success) {
      const fields:Record<string,string[]> = {};
      for (const issue of validated.error.issues) (fields[issue.path.join(".") || "form"] ??= []).push(issue.message);
      throw new AppError("BAD_REQUEST", "Check the highlighted appearance fields.", 400, fields);
    }
    const input = validated.data;
    if (key.appId === "all" && input.palette === "inherit") {
      throw new AppError("BAD_REQUEST", "Choose a palette for all apps.", 400);
    }
    const startsAt = input.startsAt ? new Date(input.startsAt) : null;
    const endsAt = input.endsAt ? new Date(input.endsAt) : null;
    if (endsAt && endsAt <= (startsAt ?? new Date())) {
      throw new AppError("BAD_REQUEST", "End time must follow the start time.", 400);
    }
    reply.header("Cache-Control", "private, no-store");
    return db.$transaction(async tx => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(5530821, hashtext(${key.market + ":" + key.appId}))::text`;
      const where = { market_appId: key };
      const before = await tx.appAppearance.findUnique({ where });
      if ((before?.version ?? 0) !== input.version) {
        throw new AppError("CONFLICT", "Appearance changed. Refresh and try again.", 409);
      }
      if (input.iconAssetId) {
        if (input.palette==="inherit") throw new AppError("BAD_REQUEST","Choose a palette or Standard when applying a custom icon.",400);
        const asset = await tx.adminRecord.findFirst({where:{id:input.iconAssetId,kind:"media",market:key.market,publishAt:{lte:new Date()}},select:{id:true}});
        if(!asset)throw new AppError("BAD_REQUEST","Choose a published icon from this market.",400);
      }
      const nativeIconVariant: string = input.palette === "inherit" ? "standard" : input.nativeIconVariant ?? before?.nativeIconVariant ?? "standard";
      const data = { nativeIconVariant, iconAssetId:input.palette==="inherit"?null:input.iconAssetId??null, palette: input.palette, startsAt, endsAt, version: input.version + 1 };
      const appearance = await tx.appAppearance.upsert({ where, create: { ...key, ...data }, update: data });
      await tx.auditLog.create({ data: {
        actorUserId: actor.userId, action: "admin.appearance.updated", resourceType: "AppAppearance",
        resourceId: key.market + ":" + key.appId, requestId: request.id,
        metadata: { fromVersion: input.version, toVersion: appearance.version, palette: input.palette, iconAssetId:appearance.iconAssetId, nativeIconVariant:appearance.nativeIconVariant, startsAt: input.startsAt, endsAt: input.endsAt, reason: input.reason },
      } });
      return { appearance };
    });
  });
}
