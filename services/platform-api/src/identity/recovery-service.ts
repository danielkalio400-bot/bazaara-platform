import { randomBytes } from "node:crypto";
import { db, Prisma } from "@bazaara/db";
import { hashPassword, sha256Base64Url, verifyPassword } from "@bazaara/security";
import { AppError } from "../errors.js";
import { queueNotificationTx } from "../notifications/service.js";
import { passwordPolicyError } from "./password-policy.js";
import { resolveIdentifier } from "./service.js";
import { requireCredentialProof,assertCredentialProofCurrent } from "./security-factors.js";

export const normalizeRecoveryCode = (code: string) => code.replace(/[\s-]/g, "").toLowerCase();
const invalidProof = () => new AppError("INVALID_GRANT", "The account identifier or recovery code is invalid or already used.", 400);

export async function generateRecoveryCodes(userId: string, currentPassword: string, totpCode?:string) {
  const digest=await requireCredentialProof(userId,currentPassword,totpCode);
  const credential = await db.passwordCredential.findUnique({ where: { userId } });
  if (!credential || !await verifyPassword(credential.passwordHash, currentPassword)) throw new AppError("UNAUTHENTICATED", "Current password is incorrect", 401);
  const codes = Array.from({ length: 10 }, () => randomBytes(20).toString("hex").match(/.{8}/g)!.join("-"));
  await db.$transaction(async (tx) => {
    await assertCredentialProofCurrent(tx,userId,digest);
    const current = await tx.passwordCredential.findUnique({ where: { userId } });
    if (current?.passwordHash !== credential.passwordHash) throw new AppError("UNAUTHENTICATED", "Your password changed. Authenticate again before creating recovery codes.", 401);
    await tx.identityRecoveryCode.updateMany({ where: { userId, usedAt: null }, data: { usedAt: new Date() } });
    await tx.identityRecoveryCode.createMany({ data: codes.map((code) => ({ userId, codeHash: sha256Base64Url(normalizeRecoveryCode(code)) })) });
    await queueNotificationTx(tx, { userId, category: "SECURITY", title: "New BazID recovery codes", body: "New one-time recovery codes were generated. Previous recovery codes are no longer valid. Store the new codes privately and offline.", mandatory: true, channels: ["EMAIL"] });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  return codes;
}

export async function recoverWithCode(input: { identifier: string; recoveryCode: string; newPassword: string }) {
  const normalizedCode = normalizeRecoveryCode(input.recoveryCode);
  if (!/^[a-f0-9]{40}$/.test(normalizedCode)) throw invalidProof();
  const user = await resolveIdentifier(input.identifier);
  const code = await db.identityRecoveryCode.findUnique({ where: { codeHash: sha256Base64Url(normalizedCode) } });
  if (!user || user.status !== "ACTIVE" || !code || code.userId !== user.id || code.usedAt) throw invalidProof();
  const emails = await db.userEmail.findMany({ where: { userId: user.id }, select: { email: true } });
  const policyError = passwordPolicyError(input.newPassword, [user.displayName ?? "", user.firstName ?? "", user.lastName ?? "", user.handle ?? "", ...emails.map((email) => email.email)]);
  if (policyError) throw new AppError("VALIDATION_ERROR", policyError, 400);
  if (user.passwordCredential && await verifyPassword(user.passwordCredential.passwordHash, input.newPassword)) throw new AppError("VALIDATION_ERROR", "Choose a new password that differs from your previous password.", 400);
  const passwordHash = await hashPassword(input.newPassword);
  try {
  await db.$transaction(async (tx) => {
    const active = await tx.user.findFirst({ where: { id: user.id, status: "ACTIVE" } });
    if (!active) throw invalidProof();
    const consumed = await tx.identityRecoveryCode.updateMany({ where: { id: code.id, userId: user.id, usedAt: null }, data: { usedAt: new Date() } });
    if (consumed.count !== 1) throw invalidProof();
    await tx.passwordCredential.upsert({ where: { userId: user.id }, create: { userId: user.id, passwordHash }, update: { passwordHash, passwordChangedAt: new Date(), failedAttempts: 0, lockedUntil: null } });
    // Recovery is a high-risk credential reset: revoke every old browser/native session and code.
    await tx.session.updateMany({ where: { userId: user.id, status: "ACTIVE" }, data: { status: "REVOKED", revokedAt: new Date() } });
    await tx.nativeSession.updateMany({ where: { userId: user.id, status: "ACTIVE" }, data: { status: "REVOKED", revokedAt: new Date() } });
    await tx.nativeAuthorizationCode.updateMany({ where: { userId: user.id, consumedAt: null }, data: { consumedAt: new Date() } });
    await tx.identityRecoveryCode.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } });
    await tx.identityTrustedDevice.updateMany({where:{userId:user.id,revokedAt:null},data:{revokedAt:new Date()}});
    await tx.identityPasskey.updateMany({where:{userId:user.id,revokedAt:null},data:{revokedAt:new Date()}});
    await tx.identityTotp.deleteMany({where:{userId:user.id}});
    await tx.identitySecurityChallenge.updateMany({where:{userId:user.id,consumedAt:null},data:{consumedAt:new Date()}});
    await tx.identityRecoveryRequest.updateMany({where:{userId:user.id,status:{notIn:["completed","denied","cancelled"]}},data:{status:"cancelled"}});
    await tx.auditLog.create({data:{actorUserId:user.id,action:"bazid.recovery.completed",resourceType:"User",resourceId:user.id,metadata:{method:"one_time_recovery_code"}}});
    await queueNotificationTx(tx, { userId: user.id, category: "SECURITY", title: "BazID account recovered", body: "A one-time recovery code reset your password. All previous sessions, app tokens and remaining recovery codes were revoked. Sign in again and review your security activity.", mandatory: true, channels: ["EMAIL"] });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (cause) {
    // Serializable conflicts are expected when the same proof is submitted concurrently.
    if ((cause as { code?: string }).code === "P2034") throw invalidProof();
    throw cause;
  }
  return { ok: true, state: "completed" as const };
}
