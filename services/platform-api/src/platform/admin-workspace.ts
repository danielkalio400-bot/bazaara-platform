import type { FastifyInstance, FastifyRequest } from "fastify";
import { db, Prisma, type AdminRecord } from "@bazaara/db";
import { LAUNCH_APP_IDS, type Permission } from "@bazaara/contracts";
import { z } from "zod";
import { requirePermission } from "../authorization.js";
import { AppError } from "../errors.js";
import { env } from "../config.js";
import { caseAppWhere } from "../support/app-scope.js";
import { BASIC_COMMISSION_BPS } from "../drive/program-policy.js";

const appId = z.enum(LAUNCH_APP_IDS);
const market = z.enum(["NG", "GH"]);
const note = z.string().trim().min(3).max(500);
const optionalText = z.string().trim().max(3000).default("");
const url = z.union([z.literal(""), z.url({ protocol: /^https$/ }).max(800).refine(value => {
  const link = new URL(value);
  return !link.username && !link.password;
})]).default("");
const date = z.iso.datetime().nullable().default(null);
const roleKey = z.string().regex(/^platform\.operations\.[a-z0-9_.-]{1,100}$/);
const payloads = {
  website: z.object({ page: z.enum(["home", "about", "help", "navigation"]), heading: z.string().trim().min(1).max(120), body: optionalText,
    mediaId:z.uuid().nullable().default(null),
    links: z.array(z.object({ label: z.string().trim().min(1).max(40), href: z.string().max(100).regex(/^#[a-z][a-z0-9-]*$/) })).max(6).default([]) }),
  announcement: z.object({ message: z.string().trim().min(1).max(1500), startsAt: date, endsAt: date }),
  media: z.object({ description: optionalText, mime: z.enum(["image/png", "image/jpeg", "image/webp"]), data: z.string().max(180000).regex(/^[A-Za-z0-9+/]+={0,2}$/) }),
  development: z.object({ notes: optionalText, source: url, checks: url, preview: url }),
  release: z.object({ channel: z.enum(["website", "expo", "native"]), environment: z.enum(["test", "staging", "production"]), checks: z.url({ protocol: /^https$/ }).max(800).refine(value => { const link = new URL(value); return !link.username && !link.password; }), artifactId: z.union([z.uuid(),z.literal("")]).default(""), rollbackTarget: optionalText }),
  incident: z.object({ detail: z.string().trim().min(1).max(3000), severity: z.enum(["low", "medium", "high", "critical"]) }),
  policy: z.object({key:z.string().min(2).max(120),enabled:z.boolean(),expectedUpdatedAt:z.iso.datetime()}),
  access: z.object({ userId: z.string().trim().min(1).max(100), roleKey }),
};
const kinds = z.enum(["website", "announcement", "media", "development", "release", "incident", "access", "policy"]);
type Kind = z.infer<typeof kinds>;
const input = z.object({ kind: kinds, appId, market, title: z.string().trim().min(1).max(140), note, payload: z.unknown() }).strict();
const transition = z.object({
  action: z.enum(["submit", "approve", "return", "publish", "restore", "unpublish", "resolve"]),
  version: z.number().int().min(1).max(2_147_483_646), note, revision: z.number().int().positive().optional(),
  evidence: url.optional(),
}).strict();
const edit = input.omit({kind:true, appId:true, market:true}).extend({version:z.number().int().min(1).max(2_147_483_646)});
const manageAccess = "operations.roles.manage";
const control = "admin.feature_flags";
const permission: Record<Kind, Permission> = {
  website: control, announcement: control, media: control, development: control, release: control,
  incident: "operations.command.read", access: manageAccess, policy: control,
};
const publicKinds = new Set(["website", "announcement", "media"]);
const workflowKinds = new Set(["website", "announcement", "media", "development", "release", "access", "policy"]);
const base = "/v1/admin/workspace";
const idSchema = z.object({ id: z.uuid() });
const conflict = () => new AppError("CONFLICT", "This record changed or this action is unavailable for its current status.", 409);
const missing = () => new AppError("NOT_FOUND", "Admin record not found.", 404);
const bad = (message: string) => new AppError("BAD_REQUEST", message, 400);

function parsePayload(kind: Kind, raw: unknown) {
  const payload = payloads[kind].parse(raw);
  if ("startsAt" in payload && payload.endsAt && Date.parse(payload.endsAt) <= (payload.startsAt ? Date.parse(payload.startsAt) : Date.now())) {
    throw bad("Expiry must follow the scheduled start.");
  }
  if ("mime" in payload) {
    const content = Buffer.from(payload.data, "base64");
    const validImage = payload.mime === "image/png" ? content.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))
      : payload.mime === "image/jpeg" ? content.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex"))
      : content.toString("ascii", 0, 4) === "RIFF" && content.toString("ascii", 8, 12) === "WEBP";
    if (content.length > 135000 || !validImage || content.toString("base64") !== payload.data) throw bad("Upload a valid PNG, JPEG or WebP image under 132 KiB.");
  }
  return payload;
}

function summary({ payload: _payload, publishedPayload: _published, ...record }: AdminRecord) {
  return record;
}

async function getAuthorized(request: FastifyRequest) {
  const { id } = idSchema.parse(request.params);
  // Access is checked before loading payloads or revisions.
  await requirePermission(request, "operations.command.read");
  const record = await db.adminRecord.findUnique({ where: { id } });
  if (!record) throw missing();
  const kind = kinds.parse(record.kind);
  const actor = await requirePermission(request, kind==="incident" && request.method!=="GET" ? "operations.support.manage" : permission[kind]);
  return { id, kind, actor };
}

async function recordRevision(tx: Prisma.TransactionClient, row: AdminRecord, actor: string, message: string, requestId: string, action: string, evidence?: string) {
  await tx.adminRevision.create({ data: {
    recordId: row.id, version: row.version, status: row.status, title: row.title,
    payload: row.payload as Prisma.InputJsonValue, actorId: actor, note: message,
  } });
  await tx.auditLog.create({ data: {
    action: "admin.workspace." + action, actorUserId: actor, resourceType: row.kind,
    resourceId: row.id, requestId,
    metadata: { appId: row.appId, market: row.market, title: row.title, status: row.status, version: row.version, reason: message, ...(evidence ? { evidence } : {}) },
  } });
}

async function updateRecord(tx: Prisma.TransactionClient, current: AdminRecord, changes: Prisma.AdminRecordUpdateManyMutationInput | Prisma.AdminRecordUncheckedUpdateManyInput) {
  const saved = await tx.adminRecord.updateMany({ where: { id: current.id, version: current.version }, data: { ...changes, version: { increment: 1 } } });
  if (!saved.count) throw conflict();
  return tx.adminRecord.findUniqueOrThrow({ where: { id: current.id } });
}

async function assignReviewedRole(tx: Prisma.TransactionClient, actorId: string, payload: Prisma.JsonValue) {
  const { userId, roleKey: key } = payloads.access.parse(payload);
  if (userId === actorId) throw new AppError("FORBIDDEN", "Another employee must approve your access.", 403);
  const [user, role] = await Promise.all([
    tx.user.findUnique({where:{id:userId}, select:{status:true}}),
    tx.role.findUnique({where:{key}, select:{id:true}}),
  ]);
  if (user?.status !== "ACTIVE" || !role) throw bad("Select an active BazID account and an existing Operations role.");
  await tx.userRole.upsert({
    where:{userId_roleId_scopeKey:{userId,roleId:role.id,scopeKey:"platform"}},
    create:{userId,roleId:role.id,scopeKey:"platform",organizationId:null}, update:{},
  });
}

export async function adminWorkspaceRoutes(app: FastifyInstance) {
  app.get(base + "/queue", async request => {
    await requirePermission(request, "operations.command.read");
    const allowed = await Promise.all(Object.entries(permission).map(async ([kind, required]) => {
      try { await requirePermission(request, required); return kind; }
      catch (error) { if (error instanceof AppError && error.statusCode === 403) return null; throw error; }
    }));
    const {state} = z.object({state:z.enum(["pending","approved","returned"]).default("pending")}).parse(request.query);
    const status = {pending:["IN_REVIEW"],approved:["APPROVED","PUBLISHED","RECORDED"],returned:["RETURNED"]}[state];
    const where = {kind:{in:allowed.filter((kind):kind is string=>kind!==null)},status:{in:status}};
    const [records, count] = await Promise.all([
      db.adminRecord.findMany({where,orderBy:{updatedAt:"desc"},take:60}), db.adminRecord.count({where}),
    ]);
    return { records: records.map(summary), count };
  });

  app.get(base + "/records", async request => {
    const { kind } = z.object({ kind:kinds }).parse(request.query);
    await requirePermission(request, permission[kind]);
    const where = { kind };
    const [rows, total] = await Promise.all([
      db.adminRecord.findMany({where,orderBy:[{updatedAt:"desc"},{id:"desc"}],take:100}),
      db.adminRecord.count({where}),
    ]);
    return { records: rows.map(summary), total };
  });

  app.post(base + "/records", { bodyLimit: 200000 }, async (request, reply) => {
    const draft = input.parse(request.body);
    const actor = await requirePermission(request, draft.kind==="incident"?"operations.support.manage":permission[draft.kind]);
    const payload = parsePayload(draft.kind, draft.payload);
    if (draft.kind === "policy" && draft.market!=="NG") throw bad("This control manages the global feature flag register.");
    if (draft.kind === "website" && draft.appId !== "website") throw bad("Website content belongs to the Bazaara website.");
    return reply.code(201).send(await db.$transaction(async tx => {
      const row = await tx.adminRecord.create({ data: { kind:draft.kind, appId:draft.appId, market:draft.market, title:draft.title,
        status:draft.kind==="incident"?"OPEN":"DRAFT", payload } });
      await recordRevision(tx, row, actor.userId, draft.note, request.id, "created");
      return { record: row };
    }));
  });

  app.get(base + "/records/:id", async request => {
    const {id} = await getAuthorized(request);
    const record = await db.adminRecord.findUniqueOrThrow({where:{id}});
    const history = await db.adminRevision.findMany({where:{recordId:id},select:{version:true,status:true,note:true,actorId:true,createdAt:true},orderBy:{version:"desc"},take:100});
    return {record,history};
  });

  app.put(base + "/records/:id", { bodyLimit: 200000 }, async request => {
    const {id,kind,actor} = await getAuthorized(request);
    const draft = edit.parse(request.body);
    const payload = parsePayload(kind, draft.payload);
    return db.$transaction(async tx => {
      const current = await tx.adminRecord.findUniqueOrThrow({where:{id}});
      if (draft.version !== current.version || !["DRAFT","RETURNED","OPEN","PUBLISHED","RECORDED"].includes(current.status)) throw conflict();
      // Each public record retains its last approved version while a replacement is in review.
      const row = await updateRecord(tx,current,{title:draft.title,payload,status:kind==="incident"?"OPEN":"DRAFT",submittedBy:null,approvedBy:null});
      await recordRevision(tx,row,actor.userId,draft.note,request.id,"draft_saved");
      return { record:row };
    });
  });

  app.post(base + "/records/:id/transition", async request => {
    const {id,kind,actor} = await getAuthorized(request);
    const command = transition.parse(request.body);
    return db.$transaction(async tx => {
      const current = await tx.adminRecord.findUniqueOrThrow({where:{id}});
      if (current.version !== command.version) throw conflict();
      const changes: Prisma.AdminRecordUncheckedUpdateManyInput = {};
      switch (command.action) {
        case "submit":
          if (!workflowKinds.has(kind) || !["DRAFT","RETURNED"].includes(current.status)) throw conflict();
          parsePayload(kind,current.payload);
          Object.assign(changes,{status:"IN_REVIEW",submittedBy:actor.userId,approvedBy:null});
          break;
        case "approve":
        case "return":
          if (current.status !== "IN_REVIEW") throw conflict();
          if (!current.submittedBy || current.submittedBy === actor.userId) throw new AppError("FORBIDDEN","A different employee must review this request.",403);
          changes.status = command.action === "return" ? "RETURNED" : "APPROVED";
          changes.approvedBy = command.action === "approve" ? actor.userId : null;
          break;
        case "publish": {
          if (current.status !== "APPROVED") throw conflict();
          if (kind === "release" && !command.evidence) throw bad("Enter the HTTPS evidence for the completed external rollout.");
          if (kind === "access") await assignReviewedRole(tx, actor.userId, current.payload);
          if (kind === "policy") {
            const {key, enabled, expectedUpdatedAt} = payloads.policy.parse(current.payload);
            const updated = await tx.featureFlag.updateMany({where:{key,updatedAt:new Date(expectedUpdatedAt)},data:{enabled}});
            if (updated.count!==1) throw conflict();
          }
          if (publicKinds.has(kind)) {
            const payload = parsePayload(kind,current.payload);
            if ("mediaId" in payload && payload.mediaId) {
              const image = await tx.adminRecord.findFirst({where:{id:payload.mediaId,kind:"media",market:current.market,publishAt:{lte:new Date()}},select:{id:true}});
              if (!image) throw bad("Choose an image published in this market.");
            }
            const time = "startsAt" in payload && payload.startsAt ? new Date(payload.startsAt) : new Date();
            const expiry = "endsAt" in payload && payload.endsAt ? new Date(payload.endsAt) : null;
            if (expiry && expiry <= new Date()) throw bad("This announcement has expired. Create a new draft with a valid window.");
            Object.assign(changes,{status:"PUBLISHED",publishAt:time,expiresAt:expiry,publishedVersion:current.version+1,publishedTitle:current.title,publishedPayload:payload});
          } else changes.status = "RECORDED";
          break;
        }
        case "restore": {
          if (!publicKinds.has(kind) || current.status === "IN_REVIEW" || !command.revision) throw conflict();
          const previous = await tx.adminRevision.findUnique({where:{recordId_version:{recordId:id,version:command.revision}}});
          if (!previous || previous.status !== "PUBLISHED") throw bad("Choose a published revision.");
          const payload = kind === "announcement" ? {...payloads.announcement.parse(previous.payload), startsAt:null, endsAt:null} : previous.payload;
          Object.assign(changes,{title:previous.title,payload,status:"DRAFT",submittedBy:null,approvedBy:null});
          break;
        }
        case "unpublish":
          if (!publicKinds.has(kind) || current.publishedVersion === null || current.status === "IN_REVIEW") throw conflict();
          Object.assign(changes,{status:"DRAFT",publishedVersion:null,publishedTitle:null,publishedPayload:Prisma.DbNull,publishAt:null,expiresAt:null,submittedBy:null,approvedBy:null});
          break;
        case "resolve":
          if (kind !== "incident" || current.status !== "OPEN") throw conflict();
          changes.status = "RESOLVED";
          break;
      }
      const row = await updateRecord(tx,current,changes);
      await recordRevision(tx,row,actor.userId,command.note,request.id,command.action,command.evidence || undefined);
      return {record:row};
    });
  });

  app.get(base + "/operations", async request => {
    await requirePermission(request,"operations.command.read");
    const open = {status:{notIn:["RESOLVED","CLOSED"]}} satisfies Prisma.SupportCaseWhereInput;
    const apps = ["shopping","grocery","food","logistics","drive","wallet"];
    const since = new Date(Date.now()-30*86400000);
    const [queues, abandoned, failedPayments] = await Promise.all([
      Promise.all(apps.map(async appId=>({appId,open:await db.supportCase.count({where:{AND:[open,caseAppWhere(appId)]}})}))),
      db.shoppingCheckout.count({where:{vertical:"SHOPPING",status:{in:["ABANDONED","EXPIRED"]},updatedAt:{gte:since}}}),
      db.shoppingOrder.count({where:{vertical:"SHOPPING",paymentStatus:"FAILED",updatedAt:{gte:since}}}),
    ]);
    return {queues,checkout:{abandoned,failedPayments}};
  });

  app.get(base + "/analytics", async request => {
    await requirePermission(request,"operations.command.read");
    const {days} = z.object({days:z.coerce.number().int().min(7).max(365).default(30)}).parse(request.query);
    const end = new Date();
    const since = new Date(end.getTime()-days*86400000);
    async function totals(from:Date,to:Date) {
      const deliveredAt = {gte:from,lt:to};
      const [shopping,food] = await Promise.all([
        db.shoppingOrder.groupBy({by:["vertical"],where:{status:"DELIVERED",currency:"NGN",deliveredAt,vertical:{in:["SHOPPING","GROCERY"]}},_count:{_all:true},_sum:{totalMinor:true}}),
        db.foodOrder.aggregate({where:{status:"DELIVERED",currency:"NGN",deliveredAt},_count:{_all:true},_sum:{totalMinor:true}}),
      ]);
      return [
        ...["SHOPPING","GROCERY"].map(vertical=>{
          const row=shopping.find(item=>item.vertical===vertical);
          return {appId:vertical.toLowerCase(),orders:row?._count._all ?? 0,grossMinor:String(row?._sum.totalMinor ?? 0n)};
        }),
        {appId:"food",orders:food._count._all,grossMinor:String(food._sum.totalMinor ?? 0n)},
      ];
    }
    const windowSize = Math.ceil(days/Math.min(12,Math.ceil(days/7)));
    const windows = [];
    for(let from=since.getTime();from<end.getTime();from+=windowSize*86400000){
      windows.push({from:new Date(from),to:new Date(Math.min(end.getTime(),from+windowSize*86400000))});
    }
    const [services,trend,newUsers] = await Promise.all([
      totals(since,end),Promise.all(windows.map(async ({from,to})=>({from,to,services:await totals(from,to)}))),
      db.user.count({where:{createdAt:{gte:since,lt:end}}}),
    ]);
    return {services,trend,newUsers,since,end,currency:"NGN"};
  });

  app.get(base + "/monitoring", async request => {
    await requirePermission(request,"operations.command.read");
    const start = Date.now();
    await db.$queryRaw`SELECT 1`;
    return { checkedAt:new Date().toISOString(), responseMs:Date.now()-start, api:"Operational", database:"Operational" };
  });

  app.get(base + "/identity", async request => {
    await requirePermission(request,"operations.command.read");
    const [drive,business] = await Promise.all([
      db.driveVerificationCase.groupBy({by:["status"],_count:{_all:true}}),
      db.businessVerification.groupBy({by:["status"],_count:{_all:true}}),
    ]);
    return {queues:[{type:"Drive driver",states:drive},{type:"Business merchant",states:business}].map(group=>({type:group.type,states:group.states.map(row=>({status:row.status,count:row._count._all}))}))};
  });

  app.get(base + "/commissions", async request => {
    await requirePermission(request, "payment.read");
    return { driveBps:BASIC_COMMISSION_BPS, logisticsBps:1000, parcelBps:env.GO_PARCEL_COMMISSION_BPS };
  });

  app.get("/v1/ecosystem/content/:appId", async (request, reply) => {
    const {appId:target} = z.object({appId}).parse(request.params);
    const now = new Date();
    const rows = await db.adminRecord.findMany({
      where:{ appId:target, market:env.REGION, kind:{in:target==="website"?["announcement","website"]:["announcement"]},
        publishAt:{lte:now}, OR:[{expiresAt:null},{expiresAt:{gt:now}}]},
      orderBy:[{publishAt:"desc"},{id:"asc"}], take:100,
      select:{ id:true, kind:true, publishedTitle:true, publishedPayload:true, expiresAt:true },
    });
    const pages:Record<string,z.output<typeof payloads.website>> = {};
    const announcements = [];
    for(const row of rows) {
      if(row.kind === "website") {
        const page = payloads.website.parse(row.publishedPayload);
        pages[page.page] ??= page;
      } else {
        const message = payloads.announcement.parse(row.publishedPayload);
        announcements.push({id:row.id,title:row.publishedTitle,message:message.message,expiresAt:row.expiresAt});
      }
    }
    reply.header("Cache-Control","no-store");
    return {pages,announcements};
  });

  app.get("/v1/ecosystem/media/:id", async (request,reply) => {
    const {id} = idSchema.parse(request.params);
    const row = await db.adminRecord.findFirst({where:{id,kind:"media",market:env.REGION,publishAt:{lte:new Date()}},select:{publishedPayload:true}});
    if (!row) throw missing();
    const {data,mime} = payloads.media.parse(row.publishedPayload);
    return reply.header("Cache-Control","no-store").header("Content-Security-Policy","default-src 'none'; sandbox").type(mime).send(Buffer.from(data,"base64"));
  });
}
