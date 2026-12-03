import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireSocialAuth } from "./common.js";
import { db, bad, createDoc, doc, state } from "./bchat-store.js";

const base = "/v1/bchat/v2/reports";
const REPORT_KIND = "BCHAT_REPORT_REQUEST";
const reportType = z.enum(["account", "channels"]);
type ReportType = z.infer<typeof reportType>;

type ReportRequest = {
  type: ReportType;
  requestedAt: string;
  readyAt: string;
  expiresAt: string;
};

const reportId = (userId: string, type: ReportType) => `bchat-report:${type}:${userId}`;
const readyDelayMs = 8_000;
const expiresMs = 7 * 24 * 60 * 60_000;

function status(row: ReportRequest | null) {
  if (!row) return { status: "idle" as const, requestedAt: null, readyAt: null, expiresAt: null };
  const now = Date.now();
  const expiresAt = Date.parse(row.expiresAt);
  if (expiresAt <= now) return { status: "expired" as const, ...row };
  return { status: Date.parse(row.readyAt) <= now ? "ready" as const : "processing" as const, ...row };
}

async function readRequest(userId: string, type: ReportType) {
  return doc<ReportRequest>(reportId(userId, type));
}

async function requestReport(userId: string, type: ReportType) {
  const existing = await readRequest(userId, type);
  const current = status(existing);
  if (current.status === "processing" || current.status === "ready") return current;
  if (existing) await db.bChatRecord.deleteMany({ where: { id: reportId(userId, type), ownerUserId: userId } });
  const requestedAt = new Date();
  const data: ReportRequest = {
    type,
    requestedAt: requestedAt.toISOString(),
    readyAt: new Date(requestedAt.getTime() + readyDelayMs).toISOString(),
    expiresAt: new Date(requestedAt.getTime() + expiresMs).toISOString(),
  };
  await createDoc(REPORT_KIND, userId, data, userId, [], new Date(data.expiresAt), reportId(userId, type));
  return status(data);
}

async function assertReady(userId: string, type: ReportType) {
  const row = await readRequest(userId, type);
  const current = status(row);
  if (current.status === "idle") throw bad("Request this report first", 409);
  if (current.status === "processing") throw bad("Your report is still being prepared", 409);
  if (current.status === "expired") throw bad("This report expired. Request a new one.", 410);
  return current;
}

async function accountReport(userId: string) {
  const [user, emails, phones, sessions, userState, profile, memberships, records] = await Promise.all([
    db.user.findUnique({ where: { id: userId }, select: { id: true, displayName: true, createdAt: true } }),
    db.userEmail.findMany({ where: { userId }, select: { email: true, verifiedAt: true, isPrimary: true, createdAt: true }, orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }] }),
    db.userPhone.findMany({ where: { userId }, select: { e164: true, verifiedAt: true, isPrimary: true, createdAt: true }, orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }] }),
    db.session.findMany({ where: { userId }, select: { id: true, deviceLabel: true, lastSeenAt: true, createdAt: true, status: true }, orderBy: { lastSeenAt: "desc" }, take: 100 }),
    state(userId),
    doc<{ about?: string; avatarAssetId?: string }>(`profile:${userId}`),
    db.chatParticipant.findMany({ where: { userId }, select: { conversationId: true, joinedAt: true }, take: 5000 }),
    db.bChatRecord.findMany({ where: { OR: [{ ownerUserId: userId }, { memberIds: { has: userId } }], kind: { in: ["GROUP", "COMMUNITY", "CHANNEL"] } }, select: { id: true, kind: true, ownerUserId: true, memberIds: true, data: true, createdAt: true }, take: 2000 }),
  ]);
  if (!user) throw bad("BazID account not found", 404);
  return {
    format: "bchat-account-report-v2",
    generatedAt: new Date().toISOString(),
    account: user,
    verifiedIdentities: {
      emails: emails.map((item) => ({ email: item.email, verified: !!item.verifiedAt, primary: item.isPrimary, addedAt: item.createdAt })),
      phones: phones.map((item) => ({ phone: item.e164, verified: !!item.verifiedAt, primary: item.isPrimary, addedAt: item.createdAt })),
    },
    profile: { about: profile?.about ?? "", avatarConfigured: !!profile?.avatarAssetId },
    preferences: userState.prefs,
    contacts: userState.contacts,
    linkedDevices: sessions.map((item) => ({ id: item.id, deviceLabel: item.deviceLabel, status: item.status, createdAt: item.createdAt, lastSeenAt: item.lastSeenAt })),
    conversations: { memberships: memberships.length },
    workspaces: records.map((item) => ({
      id: item.id,
      kind: item.kind,
      role: item.ownerUserId === userId ? "owner" : ((item.data as { admins?: string[] })?.admins?.includes(userId) ? "admin" : "member"),
      memberCount: item.memberIds.length,
      createdAt: item.createdAt,
    })),
    excluded: ["message bodies", "media bytes", "authentication secrets", "password hashes", "call signaling payloads"],
  };
}

async function channelsReport(userId: string) {
  const rows = await db.bChatRecord.findMany({
    where: { kind: "CHANNEL", OR: [{ ownerUserId: userId }, { memberIds: { has: userId } }] },
    orderBy: { createdAt: "desc" },
    take: 2000,
  });
  return {
    format: "bchat-channels-report-v2",
    generatedAt: new Date().toISOString(),
    channels: rows.map((row) => {
      const data = row.data as { name?: string; description?: string; admins?: string[]; mutedBy?: string[] };
      return {
        id: row.id,
        name: data.name ?? "Channel",
        description: data.description ?? "",
        role: row.ownerUserId === userId ? "owner" : data.admins?.includes(userId) ? "admin" : "follower",
        following: row.memberIds.includes(userId),
        followers: row.memberIds.length,
        muted: data.mutedBy?.includes(userId) ?? false,
        createdAt: row.createdAt,
      };
    }),
    note: "This report contains channel/account activity metadata and does not include private chat message content.",
  };
}

export async function bchatReportRoutes(app: FastifyInstance) {
  app.get(base, async (req) => {
    const { userId } = await requireSocialAuth(req);
    const [account, channels] = await Promise.all([readRequest(userId, "account"), readRequest(userId, "channels")]);
    return { account: status(account), channels: status(channels) };
  });

  app.post(base + "/:type/request", async (req) => {
    const { userId } = await requireSocialAuth(req);
    const { type } = z.object({ type: reportType }).parse(req.params);
    return requestReport(userId, type);
  });

  app.get(base + "/:type/download", async (req) => {
    const { userId } = await requireSocialAuth(req);
    const { type } = z.object({ type: reportType }).parse(req.params);
    await assertReady(userId, type);
    return type === "account" ? accountReport(userId) : channelsReport(userId);
  });

  app.delete(base + "/:type", async (req) => {
    const { userId } = await requireSocialAuth(req);
    const { type } = z.object({ type: reportType }).parse(req.params);
    await db.bChatRecord.deleteMany({ where: { id: reportId(userId, type), ownerUserId: userId, kind: REPORT_KIND } });
    return { deleted: true };
  });
}

// BCHAT_FULL_2026_V400_REPORTS
