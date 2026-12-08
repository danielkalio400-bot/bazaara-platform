import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { db } from "@bazaara/db";
import { env } from "../config.js";
import { audit } from "../audit.js";
import { requireAuth } from "../auth.js";
import { identifierLoginSchema, loginSchema, registerSchema } from "./schemas.js";
import { changePassword, loginWithEmail, loginWithIdentifier, registerWithEmail, revokeSession } from "./service.js";
import { generateRecoveryCodes, recoverWithCode } from "./recovery-service.js";
import { handlePolicyError, normalizeHandle } from "./identifier-policy.js";
import { AppError } from "../errors.js";
import { identitySecurityRoutes } from "./security-routes.js";
import { totpConfigured,webauthnConfigured } from "./security-factors.js";

function meta(request: FastifyRequest) {
  return { ipAddress: request.ip, userAgent: request.headers["user-agent"] };
}
function setSessionCookie(reply: any, rawToken: string, expiresAt: Date) {
  reply.setCookie(env.BAZID_COOKIE_NAME, rawToken, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: env.NODE_ENV === "production",
    expires: expiresAt,
  });
}

import { primaryEmailVerificationRoutes, emailVerificationConfigured } from "./email-verification-local.js";

export async function identityRoutes(app: FastifyInstance) {
  await identitySecurityRoutes(app);
  await primaryEmailVerificationRoutes(app);
  app.addHook("onSend", async (_request, reply, payload) => { reply.header("cache-control", "no-store"); return payload; });
  app.get("/v1/bazid/handles/availability", { config: { rateLimit: { max: 40, timeWindow: "15 minutes" } } }, async (request) => {
    const input = z.object({ handle: z.string().max(100) }).parse(request.query);
    const handle = normalizeHandle(input.handle);
    const policyError = handlePolicyError(handle);
    if (policyError) return { handle, available: false, message: policyError };
    return { handle, available: !await db.user.findUnique({ where: { handle }, select: { id: true } }) };
  });
  app.get("/v1/bazid/security", async (request) => {
    const auth = await requireAuth(request);
    if (auth.channel !== "WEB") throw new AppError("FORBIDDEN", "Review account security using your BazID browser session.", 403);
    const [credential, recoveryCodes, nativeSessions, activity, events, passkeys, totp, devices] = await Promise.all([
      db.passwordCredential.findUnique({ where: { userId: auth.userId }, select: { passwordChangedAt: true } }),
      db.identityRecoveryCode.count({ where: { userId: auth.userId, usedAt: null } }),
      db.nativeSession.findMany({ where: { userId: auth.userId, status: "ACTIVE", refreshExpiresAt: { gt: new Date() } }, select: { id: true, clientId: true, deviceLabel: true, userAgent: true, createdAt: true, lastSeenAt: true, refreshExpiresAt: true } }),
      db.loginAttempt.findMany({ where: { userId: auth.userId }, orderBy: { createdAt: "desc" }, take: 20, select: { id: true, createdAt: true, success: true, userAgent: true, reason: true } }),
      db.notification.findMany({ where: { userId: auth.userId, category: "SECURITY" }, orderBy: { createdAt: "desc" }, take: 20, select: { id: true, title: true, body: true, createdAt: true } }),
      db.identityPasskey.findMany({where:{userId:auth.userId,revokedAt:null},select:{id:true,nickname:true,createdAt:true,lastUsedAt:true,deviceType:true,backedUp:true}}),
      db.identityTotp.findUnique({where:{userId:auth.userId},select:{verifiedAt:true}}),
      db.identityTrustedDevice.findMany({where:{userId:auth.userId,revokedAt:null},select:{id:true,nickname:true,createdAt:true,lastUsedAt:true}}),
    ]);
    return { release: "bazid-unified2026-v17", password: { configured: Boolean(credential), changedAt: credential?.passwordChangedAt ?? null }, recovery: { availableCodes: recoveryCodes, method: "single_use_codes" }, nativeSessions, activity, events, passkeys, totp: {enabled:Boolean(totp?.verifiedAt),configured:totpConfigured()}, devices, capabilities: { emailVerification: emailVerificationConfigured(), bmailProvisioning: false, passkeys: webauthnConfigured(), totp: totpConfigured(), trustedDevices: true, delayedRecovery: "proof_required" } };
  });
  app.post("/v1/bazid/recovery/codes", { config: { rateLimit: { max: 5, timeWindow: "15 minutes" } } }, async (request) => {
    const auth = await requireAuth(request);
    if (auth.channel !== "WEB") throw new AppError("FORBIDDEN", "Create recovery codes in your BazID browser session.", 403);
    const input = z.object({ currentPassword: z.string().min(1).max(256),totpCode:z.string().regex(/^\d{6}$/).optional() }).parse(request.body);
    const codes = await generateRecoveryCodes(auth.userId, input.currentPassword,input.totpCode);
    await audit({ actorUserId: auth.userId, action: "bazid.recovery.codes.created", resourceType: "User", resourceId: auth.userId, requestId: request.id });
    return { codes, message: "Save these codes privately. They will not be shown again. Previous codes were invalidated." };
  });
  app.post("/v1/bazid/recovery/complete", { config: { rateLimit: { max: 5, timeWindow: "15 minutes" } } }, async (request, reply) => {
    const input = z.object({ identifier: z.string().trim().min(1).max(320), recoveryCode: z.string().min(1).max(100), newPassword: z.string().min(12).max(256) }).parse(request.body);
    const result = await recoverWithCode(input);
    reply.clearCookie(env.BAZID_COOKIE_NAME, { path: "/" });
    return result;
  });
  app.delete("/v1/bazid/native-sessions/:sessionId", async (request, reply) => {
    const auth = await requireAuth(request);
    if (auth.channel !== "WEB") throw new AppError("FORBIDDEN", "Review app sessions in your BazID browser session.", 403);
    const { sessionId } = z.object({ sessionId: z.string().min(1).max(120) }).parse(request.params);
    const result = await db.nativeSession.updateMany({ where: { id: sessionId, userId: auth.userId, status: "ACTIVE" }, data: { status: "REVOKED", revokedAt: new Date() } });
    if (!result.count) throw new AppError("NOT_FOUND", "Session not found", 404);
    await audit({ actorUserId: auth.userId, action: "bazid.native.session.revoke", resourceType: "NativeSession", resourceId: sessionId, requestId: request.id });
    return reply.code(204).send();
  });
  app.post("/v1/bazid/sessions/revoke-others", async (request) => {
    const auth = await requireAuth(request);
    if (auth.channel !== "WEB") throw new AppError("FORBIDDEN", "Manage sessions in your BazID browser session.", 403);
    const result = await db.$transaction(async (tx) => {
      const browser = await tx.session.updateMany({ where: { userId: auth.userId, status: "ACTIVE", id: { not: auth.sessionId } }, data: { status: "REVOKED", revokedAt: new Date() } });
      const native = await tx.nativeSession.updateMany({ where: { userId: auth.userId, status: "ACTIVE" }, data: { status: "REVOKED", revokedAt: new Date() } });
      await tx.nativeAuthorizationCode.updateMany({ where: { userId: auth.userId, consumedAt: null }, data: { consumedAt: new Date() } });
      return { browser: browser.count, native: native.count };
    });
    await audit({ actorUserId: auth.userId, action: "bazid.sessions.revoke_others", resourceType: "User", resourceId: auth.userId, requestId: request.id });
    return { ok: true, revoked: result };
  });
  app.post("/v1/bazid/login/identifier", { config: { rateLimit: { max: 20, timeWindow: "15 minutes" } } }, async (request, reply) => {
    const input = identifierLoginSchema.parse(request.body);
    const { user, rawToken, session } = await loginWithIdentifier(input, meta(request));
    setSessionCookie(reply, rawToken, session.expiresAt);
    await audit({ actorUserId: user.id, action: "bazid.login", resourceType: "Session", resourceId: session.id, requestId: request.id, ipAddress: request.ip });
    return { user: { id: user.id, displayName: user.displayName, verificationLevel: user.verificationLevel } };
  });
  app.post("/v1/bazid/register/email", { config: { rateLimit: { max: 10, timeWindow: "15 minutes" } } }, async (request, reply) => {
    const input = registerSchema.parse(request.body);
    const { user, rawToken, session } = await registerWithEmail(input, meta(request));
    setSessionCookie(reply, rawToken, session.expiresAt);
    await audit({ actorUserId: user.id, action: "bazid.register", resourceType: "User", resourceId: user.id, requestId: request.id, ipAddress: request.ip });
    return reply.code(201).send({ user: { id: user.id, displayName: user.displayName, verificationLevel: user.verificationLevel } });
  });

  app.post("/v1/bazid/login/email", { config: { rateLimit: { max: 20, timeWindow: "15 minutes" } } }, async (request, reply) => {
    const input = loginSchema.parse(request.body);
    const { user, rawToken, session } = await loginWithEmail(input, meta(request));
    setSessionCookie(reply, rawToken, session.expiresAt);
    await audit({ actorUserId: user.id, action: "bazid.login", resourceType: "Session", resourceId: session.id, requestId: request.id, ipAddress: request.ip });
    return { user: { id: user.id, displayName: user.displayName, verificationLevel: user.verificationLevel } };
  });

  app.post("/v1/bazid/logout", async (request, reply) => {
    const auth = await requireAuth(request);
    await revokeSession(auth.userId, auth.sessionId);
    reply.clearCookie(env.BAZID_COOKIE_NAME, { path: "/" });
    await audit({ actorUserId: auth.userId, action: "bazid.logout", resourceType: "Session", resourceId: auth.sessionId, requestId: request.id, ipAddress: request.ip });
    return reply.code(204).send();
  });

  app.get("/v1/bazid/me", async (request) => {
    const auth = await requireAuth(request);
    const user = await db.user.findUniqueOrThrow({
      where: { id: auth.userId },
      select: {
        id: true, displayName: true, handle: true, locale: true, verificationLevel: true,
        emails: { select: { email: true, verifiedAt: true, isPrimary: true } },
        phones: { select: { e164: true, verifiedAt: true, isPrimary: true } },
      },
    });
    return { user };
  });

  app.patch("/v1/bazid/me", async (request) => {
    const auth = await requireAuth(request);
    const input = z.object({
      displayName: z.string().trim().max(100).optional(),
      locale: z.enum(["en-NG", "pcm-NG", "ha-NG", "yo-NG", "ig-NG", "ef-NG"]).optional(),
    }).parse(request.body);
    const user = await db.user.update({
      where: { id: auth.userId },
      data: {
        displayName: input.displayName === undefined ? undefined : input.displayName || null,
        locale: input.locale,
      },
      select: {
        id: true, displayName: true, handle: true, locale: true, verificationLevel: true,
        emails: { select: { email: true, verifiedAt: true, isPrimary: true } },
        phones: { select: { e164: true, verifiedAt: true, isPrimary: true } },
      },
    });
    await audit({ actorUserId: auth.userId, action: "bazid.profile.updated", resourceType: "User", resourceId: auth.userId, requestId: request.id, ipAddress: request.ip });
    return { user };
  });

  app.post("/v1/bazid/password", { config: { rateLimit: { max: 10, timeWindow: "15 minutes" } } }, async (request) => {
    const auth = await requireAuth(request);
    if (auth.channel !== "WEB") throw new AppError("FORBIDDEN", "Change your master password in the BazID browser portal.", 403);
    const input = z.object({ currentPassword: z.string().min(1).max(256), newPassword: z.string().min(12).max(256),totpCode:z.string().regex(/^\d{6}$/).optional() }).parse(request.body);
    await changePassword(auth.userId, auth.sessionId, input.currentPassword, input.newPassword,input.totpCode);
    await audit({ actorUserId: auth.userId, action: "bazid.password.changed", resourceType: "User", resourceId: auth.userId, requestId: request.id, ipAddress: request.ip });
    return { ok: true };
  });

  app.get("/v1/bazid/sessions", async (request) => {
    const auth = await requireAuth(request);
    const sessions = await db.session.findMany({
      where: { userId: auth.userId, status: "ACTIVE", expiresAt: { gt: new Date() } },
      orderBy: { lastSeenAt: "desc" },
      select: { id: true, createdAt: true, lastSeenAt: true, expiresAt: true, ipAddress: true, userAgent: true, deviceLabel: true },
    });
    return { sessions: sessions.map((s) => ({ ...s, current: s.id === auth.sessionId })) };
  });

  app.delete("/v1/bazid/sessions/:sessionId", async (request, reply) => {
    const auth = await requireAuth(request);
    const { sessionId } = request.params as { sessionId: string };
    await revokeSession(auth.userId, sessionId);
    await audit({ actorUserId: auth.userId, action: "bazid.session.revoke", resourceType: "Session", resourceId: sessionId, requestId: request.id, ipAddress: request.ip });
    if (sessionId === auth.sessionId) reply.clearCookie(env.BAZID_COOKIE_NAME, { path: "/" });
    return reply.code(204).send();
  });
}
