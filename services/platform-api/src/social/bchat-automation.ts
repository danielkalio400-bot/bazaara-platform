// BCHAT_V4_0_2_TYPECHECK_HOTFIX
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireSocialAuth } from "./common.js";
import { cleanupOwnUploads } from "./bchat-media.js";
import { db, changeDoc, doc } from "./bchat-store.js";

const base = "/v1/bchat/v2/automation";
const KIND = "BCHAT_AUTOMATION_POLICY";

type Policy = {
  retryUploads: boolean;
  adaptiveMedia: boolean;
  autoStorageCleanup: boolean;
  autoCallRecovery: boolean;
  backupHealth: boolean;
  cleanupIntervalHours: 12 | 24 | 72 | 168;
  lastCleanupAt: string | null;
  lastCleanupRemoved: number;
  lastCleanupBytes: number;
  lastError: string | null;
};

const defaults = (): Policy => ({
  retryUploads: true,
  adaptiveMedia: true,
  autoStorageCleanup: true,
  autoCallRecovery: true,
  backupHealth: true,
  cleanupIntervalHours: 24,
  lastCleanupAt: null,
  lastCleanupRemoved: 0,
  lastCleanupBytes: 0,
  lastError: null,
});
const id = (userId: string) => `bchat-automation:${userId}`;

export async function readAutomationPolicy(userId: string) {
  return {...defaults(), ...await doc<Policy>(id(userId))};
}
async function writePolicy(userId: string, change: (value: Policy) => Policy | Promise<Policy>) {
  return changeDoc<Policy>(id(userId), KIND, userId, defaults, change, userId);
}

async function cleanup(userId: string, policy?: Policy) {
  const resolvedPolicy = policy ?? await readAutomationPolicy(userId);
  try {
    const result = await cleanupOwnUploads(userId, Math.max(60 * 60_000, resolvedPolicy.cleanupIntervalHours * 60 * 60_000));
    return writePolicy(userId, (current) => ({
      ...current,
      lastCleanupAt: new Date().toISOString(),
      lastCleanupRemoved: result.removed,
      lastCleanupBytes: result.bytes,
      lastError: null,
    }));
  } catch (cause) {
    const lastError = cause instanceof Error ? cause.message.slice(0, 500) : "Automatic cleanup failed";
    await writePolicy(userId, (current) => ({ ...current, lastError })).catch(() => {});
    throw cause;
  }
}

export async function processBChatAutomations(limit = 25) {
  const rows = await db.bChatRecord.findMany({ where: { kind: KIND }, orderBy: { updatedAt: "asc" }, take: 500 });
  const due = rows.filter((row) => {
    const policy = row.data as unknown as Policy;
    if (!policy.autoStorageCleanup) return false;
    const interval = (policy.cleanupIntervalHours ?? 24) * 60 * 60_000;
    return !policy.lastCleanupAt || Date.now() - Date.parse(policy.lastCleanupAt) >= interval;
  }).slice(0, Math.max(1, Math.min(100, limit)));
  const results: Array<{ userId: string; ok: boolean; error?: string }> = [];
  for (const row of due) {
    try {
      await cleanup(row.ownerUserId, row.data as unknown as Policy);
      results.push({ userId: row.ownerUserId, ok: true });
    } catch (cause) {
      results.push({ userId: row.ownerUserId, ok: false, error: cause instanceof Error ? cause.message : "Automation failed" });
    }
  }
  return { processed: results.length, results };
}

export function startBChatAutomationWorker(input: { intervalMs?: number; log?: { info: (...args: any[]) => void; error: (...args: any[]) => void } } = {}) {
  const intervalMs = Math.max(60_000, input.intervalMs ?? 15 * 60_000);
  let stopped = false;
  let running = false;
  const tick = async () => {
    if (stopped || running) return;
    running = true;
    try {
      const result = await processBChatAutomations();
      if (result.processed) input.log?.info({ processed: result.processed }, "BChat automation jobs processed");
    } catch (error) {
      input.log?.error({ err: error }, "BChat automation worker failed");
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => void tick(), intervalMs);
  timer.unref?.();
  void tick();
  return () => { stopped = true; clearInterval(timer); };
}

export async function bchatAutomationRoutes(app: FastifyInstance) {
  app.get(base, async (req) => {
    const { userId } = await requireSocialAuth(req);
    // Materialize defaults so the background worker can service this account automatically.
    const existing = await doc<Policy>(id(userId));
    const policy = existing ?? await writePolicy(userId, (value) => value);
    return { policy, engine: "server+client", updatedAt: new Date().toISOString() };
  });

  app.patch(base, async (req) => {
    const { userId } = await requireSocialAuth(req);
    const input = z.object({
      retryUploads: z.boolean().optional(),
      adaptiveMedia: z.boolean().optional(),
      autoStorageCleanup: z.boolean().optional(),
      autoCallRecovery: z.boolean().optional(),
      backupHealth: z.boolean().optional(),
      cleanupIntervalHours: z.union([z.literal(12), z.literal(24), z.literal(72), z.literal(168)]).optional(),
    }).strict().parse(req.body);
    const policy = await writePolicy(userId, (current) => ({ ...current, ...input }));
    return { policy, engine: "server+client", updatedAt: new Date().toISOString() };
  });

  app.post(base + "/cleanup/run", async (req) => {
    const { userId } = await requireSocialAuth(req);
    const policy = await cleanup(userId);
    return { policy, ranAt: new Date().toISOString() };
  });
}

// BCHAT_FULL_2026_V400_AUTOMATION
