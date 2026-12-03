import { db, Prisma } from "@bazaara/db";
import { hashPassword, newOpaqueToken, sha256Base64Url, verifyPassword } from "@bazaara/security";
import { env } from "../config.js";
import { AppError } from "../errors.js";
import { passwordPolicyError } from "./password-policy.js";
import { queueNotificationTx } from "../notifications/service.js";
import { normalizeHandle, parsePrivateBirthday } from "./identifier-policy.js";
import { consumeTotp, requireCredentialProof,assertCredentialProofCurrent } from "./security-factors.js";

const normalizeEmail = (email: string) => email.trim().toLowerCase();
const sessionExpiry = () => new Date(Date.now() + env.BAZID_SESSION_TTL_HOURS * 60 * 60 * 1000);

type RequestMeta = { ipAddress?: string; userAgent?: string };
let dummyPasswordHash: Promise<string> | undefined;
const dummyHash = () => dummyPasswordHash ??= hashPassword(newOpaqueToken(48));

export async function resolveIdentifier(identifier: string) {
  const normalized = identifier.trim().toLowerCase();
  if (/^\+[1-9]\d{6,14}$/.test(normalized)) {
    const phone = await db.userPhone.findUnique({ where: { e164: normalized }, include: { user: { include: { passwordCredential: true } } } });
    // Only a genuinely verified phone is an authentication identifier.
    return phone?.verifiedAt ? phone.user : undefined;
  }
  if (normalized.startsWith("@")) {
    return await db.user.findUnique({ where: { handle: normalizeHandle(normalized) }, include: { passwordCredential: true } }) ?? undefined;
  }
  const email = await db.userEmail.findUnique({ where: { normalized }, include: { user: { include: { passwordCredential: true } } } });
  return email?.user;
}

export async function createSession(userId: string, meta: RequestMeta, database: Pick<Prisma.TransactionClient, "session"> = db) {
  const rawToken = newOpaqueToken(32);
  const session = await database.session.create({
    data: {
      userId,
      tokenHash: sha256Base64Url(rawToken),
      expiresAt: sessionExpiry(),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
    },
  });
  return { rawToken, session };
}

export async function registerWithEmail(input: { email: string; password: string; displayName?: string; firstName?: string; lastName?: string; birthDate?: string; region?: string; handle?: string }, meta: RequestMeta) {
  const normalized = normalizeEmail(input.email);
  const policyError = passwordPolicyError(input.password, [normalized, input.displayName ?? "", input.firstName ?? "", input.lastName ?? "", input.handle ?? ""]);
  if (policyError) throw new AppError("VALIDATION_ERROR", policyError, 400);
  const passwordHash = await hashPassword(input.password);
  try {
    const user = await db.$transaction(async (tx) => {
      const created = await tx.user.create({ data: { displayName: input.displayName, firstName: input.firstName, lastName: input.lastName, birthDate: input.birthDate ? parsePrivateBirthday(input.birthDate) : undefined, region: input.region, handle: input.handle ? normalizeHandle(input.handle) : undefined } });
      await tx.userEmail.create({ data: { userId: created.id, email: input.email.trim(), normalized, isPrimary: true } });
      await tx.passwordCredential.create({ data: { userId: created.id, passwordHash } });
      await tx.outboxEvent.create({
        data: { aggregateType: "User", aggregateId: created.id, eventType: "BazIDUserRegistered", payload: { userId: created.id } },
      });
      return created;
    });
    const { rawToken, session } = await createSession(user.id, meta);
    return { user, rawToken, session };
  } catch (error: unknown) {
    const maybe = error as { code?: string };
    if (maybe.code === "P2002") throw new AppError("CONFLICT", "Account creation could not be completed with these identifiers. Choose another handle or sign in with your email.", 409);
    throw error;
  }
}

export async function loginWithEmail(input: { email: string; password: string; totpCode?: string }, meta: RequestMeta) {
  return loginWithIdentifier({ identifier: input.email, password: input.password,totpCode:input.totpCode }, meta);
}

export async function loginWithIdentifier(input: { identifier: string; password: string; totpCode?: string }, meta: RequestMeta) {
  const normalized = input.identifier.trim().toLowerCase();
  const user = await resolveIdentifier(normalized);
  const credential = user?.passwordCredential;
  const now = new Date();
  const locked = Boolean(credential?.lockedUntil && credential.lockedUntil > now);
  // Unknown and locked identifiers still perform the memory-hard verification work.
  const verified = await verifyPassword(credential && !locked ? credential.passwordHash : await dummyHash(), input.password);
  const valid = Boolean(credential && !locked && verified);

  if (credential && !valid && !locked) {
    const updated = await db.passwordCredential.update({
      where: { userId: credential.userId },
      data: {
        failedAttempts: { increment: 1 },
      },
    });
    if (updated.failedAttempts >= 5) await db.passwordCredential.update({ where: { userId: credential.userId }, data: { lockedUntil: new Date(Date.now() + 15 * 60 * 1000) } });
  }

  const attempt = await db.loginAttempt.create({
    data: {
      userId: user?.id,
      identifier: normalized,
      success: false,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      reason: locked ? "TEMPORARILY_LOCKED" : !valid ? "INVALID_CREDENTIALS" : user?.status !== "ACTIVE" ? "USER_NOT_ACTIVE" : undefined,
    },
  });
  if (!valid || !user || user.status !== "ACTIVE") {
    throw new AppError("UNAUTHENTICATED", "Account identifier or password is incorrect", 401);
  }
  const totp = await db.identityTotp.findUnique({where:{userId:user.id}});
  if(totp?.verifiedAt) {
    if(!input.totpCode) throw new AppError("UNAUTHENTICATED","Enter the six-digit code from your authenticator app.",401,{totpCode:["required"]});
    await consumeTotp(user.id,input.totpCode);
  }
  if(credential!.failedAttempts>0||credential!.lockedUntil)await db.passwordCredential.update({where:{userId:user.id},data:{failedAttempts:0,lockedUntil:null}});
  const { rawToken, session } = await db.$transaction(async (tx) => {
    const current = await tx.passwordCredential.findUnique({ where: { userId: user.id } });
    const account = await tx.user.findUnique({ where: { id: user.id }, select: { status: true } });
    const currentFactor = await tx.identityTotp.findUnique({ where: { userId: user.id } });
    const factorChanged = Boolean(totp?.verifiedAt) !== Boolean(currentFactor?.verifiedAt) || (totp?.verifiedAt && (totp.id !== currentFactor?.id || totp.secretCiphertext !== currentFactor?.secretCiphertext));
    if (current?.passwordHash !== credential!.passwordHash || account?.status !== "ACTIVE" || factorChanged) throw new AppError("UNAUTHENTICATED", "Account authentication changed. Sign in again.", 401);
    const created=await createSession(user.id, meta, tx);
    await queueNotificationTx(tx,{userId:user.id,category:"SECURITY",title:"New BazID sign-in",body:"A browser signed in to your BazID account. Review your sessions if this was not you.",mandatory:true,channels:["EMAIL"]});
    return created;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  await db.loginAttempt.update({where:{id:attempt.id},data:{success:true}});
  return { user, rawToken, session };
}

export async function revokeSession(userId: string, sessionId: string) {
  const result = await db.session.updateMany({
    where: { id: sessionId, userId, status: "ACTIVE" },
    data: { status: "REVOKED", revokedAt: new Date() },
  });
  if (result.count === 0) throw new AppError("NOT_FOUND", "Session not found", 404);
}


export async function changePassword(userId: string, currentSessionId: string, currentPassword: string, newPassword: string,totpCode?:string) {
  const digest=await requireCredentialProof(userId,currentPassword,totpCode);
  const credential = await db.passwordCredential.findUnique({ where: { userId } });
  if (!credential) throw new AppError("CONFLICT", "Password authentication is not configured for this BazID", 409);
  const valid = await verifyPassword(credential.passwordHash, currentPassword);
  if (!valid) throw new AppError("UNAUTHENTICATED", "Current password is incorrect", 401);
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, include: { emails: true } });
  const policyError = passwordPolicyError(newPassword, [user.displayName ?? "", user.firstName ?? "", user.lastName ?? "", user.handle ?? "", ...user.emails.map((email) => email.email)]);
  if (policyError) throw new AppError("VALIDATION_ERROR", policyError, 400);
  if (await verifyPassword(credential.passwordHash, newPassword)) throw new AppError("VALIDATION_ERROR", "Choose a new password that differs from your current password.", 400);
  const passwordHash = await hashPassword(newPassword);
  await db.$transaction(async (tx) => {
    await assertCredentialProofCurrent(tx,userId,digest);
    const updated = await tx.passwordCredential.updateMany({
      where: { userId, passwordHash: credential.passwordHash },
      data: { passwordHash, passwordChangedAt: new Date(), failedAttempts: 0, lockedUntil: null },
    });
    if (updated.count !== 1) throw new AppError("UNAUTHENTICATED", "Your password changed. Authenticate again.", 401);
    await tx.session.updateMany({
      where: { userId, status: "ACTIVE", id: { not: currentSessionId } },
      data: { status: "REVOKED", revokedAt: new Date() },
    });
    await tx.nativeSession.updateMany({ where: { userId, status: "ACTIVE" }, data: { status: "REVOKED", revokedAt: new Date() } });
    await tx.nativeAuthorizationCode.updateMany({ where: { userId, consumedAt: null }, data: { consumedAt: new Date() } });
    await tx.identitySecurityChallenge.updateMany({ where: { userId, consumedAt: null }, data: { consumedAt: new Date() } });
    await tx.identityTotp.deleteMany({ where: { userId, verifiedAt: null } });
    await tx.identityRecoveryRequest.updateMany({ where: { userId, status: { notIn: ["completed", "denied", "cancelled"] } }, data: { status: "cancelled" } });
    await queueNotificationTx(tx, { userId, category: "SECURITY", title: "BazID password changed", body: "Your password changed. Other browser sessions and all native app tokens were revoked. Review your Security Center if you did not make this change.", mandatory: true, channels: ["EMAIL"] });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}
