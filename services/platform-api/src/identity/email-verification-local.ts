import { createHmac, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { db, Prisma } from "@bazaara/db";
import { z } from "zod";
import { env } from "../config.js";
import { requireAuth } from "../auth.js";
import { AppError } from "../errors.js";
import { resendLocalEnabled, sendResendEmail } from "../notifications/resend.js";

const KIND = "BAZID_PRIMARY_EMAIL_LOCAL_V1";
const TTL = 5 * 60_000;
const COOLDOWN = 60_000;
const MAX_ATTEMPTS = 5;
const payloadSchema = z.object({
  nonce: z.string().uuid(), emailId: z.string(), normalized: z.string(),
  sessionId: z.string(), attempts: z.number().int().nonnegative(),
  sent: z.boolean()
});
const mailbox = z.string().trim().email().max(320);

function settings() {
  const recipient = mailbox.safeParse(process.env.BAZAARA_RESEND_TEST_EMAIL);
  const secret = process.env.BAZID_EMAIL_OTP_SECRET ?? "";
  let localDb = false;
  try { localDb = ["localhost", "127.0.0.1", "[::1]"].includes(new URL(process.env.DATABASE_URL ?? "").hostname); } catch {}
  const enabled = localDb && resendLocalEnabled() &&
    process.env.BAZID_EMAIL_VERIFICATION_LOCAL_ENABLED === "true" &&
    Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL) &&
    /^[a-f0-9]{64}$/i.test(secret) && recipient.success;
  return enabled && recipient.success ? { recipient: recipient.data, secret } : null;
}
export function emailVerificationConfigured() { return settings() !== null; }
function configured() {
  const cfg = settings();
  if (!cfg) throw new AppError("PROVIDER_UNAVAILABLE", "Local email verification is not configured.", 503);
  return cfg;
}
async function browserAuth(req: FastifyRequest, mutation = false) {
  const auth = await requireAuth(req);
  if (auth.channel !== "WEB") throw new AppError("FORBIDDEN", "Use the BazID browser account page.", 403);
  if (mutation && req.headers.origin !== new URL(env.BAZID_AUTHORIZATION_ENDPOINT).origin)
    throw new AppError("FORBIDDEN", "Use the configured BazID web origin.", 403);
  return auth;
}
async function lock(tx: Prisma.TransactionClient, userId: string) {
  const rows = await tx.$queryRaw<{id:string}[]>`SELECT "id" FROM "User" WHERE "id"=${userId} AND "status"='ACTIVE' FOR UPDATE`;
  if (rows.length !== 1) throw new AppError("FORBIDDEN", "Account is unavailable.", 403);
}
async function primary(tx: Prisma.TransactionClient, userId: string) {
  const rows = await tx.userEmail.findMany({where:{userId,isPrimary:true},take:2});
  if (rows.length !== 1) throw new AppError("CONFLICT", "A single primary email is required.", 409);
  return rows[0]!;
}
function digest(secret: string, userId: string, p: z.infer<typeof payloadSchema>, code: string) {
  return createHmac("sha256", Buffer.from(secret,"hex"))
    .update(JSON.stringify([KIND,userId,p.emailId,p.normalized,p.sessionId,p.nonce,code])).digest("hex");
}
function matches(a: string, b: string) {
  return /^[a-f0-9]{64}$/i.test(a) && /^[a-f0-9]{64}$/i.test(b) &&
    timingSafeEqual(Buffer.from(a,"hex"),Buffer.from(b,"hex"));
}
async function record(tx: Prisma.TransactionClient, req: FastifyRequest, userId: string, emailId: string, action: string) {
  await tx.auditLog.create({data:{actorUserId:userId,action,resourceType:"UserEmail",resourceId:emailId,requestId:req.id,ipAddress:req.ip}});
}
export async function primaryEmailVerificationRoutes(app: FastifyInstance) {
  app.get("/v1/bazid/email-verification/status", async req => {
    const auth = await browserAuth(req);
    const cfg = settings();
    const email = await db.userEmail.findFirst({where:{userId:auth.userId,isPrimary:true},select:{normalized:true,verifiedAt:true}});
    return {configured:Boolean(cfg), eligible:Boolean(cfg && email && email.normalized.toLowerCase()===cfg.recipient.toLowerCase()), verified:Boolean(email?.verifiedAt)};
  });

  app.post("/v1/bazid/email-verification/send", {config:{rateLimit:{max:10,timeWindow:"15 minutes"}}}, async req => {
    const auth = await browserAuth(req,true);
    const cfg = configured();
    z.object({}).strict().parse(req.body ?? {});
    const code = String(randomInt(0,1_000_000)).padStart(6,"0");
    const issued = await db.$transaction(async tx => {
      await lock(tx,auth.userId);
      const email = await primary(tx,auth.userId);
      if (email.verifiedAt) return null;
      if (email.normalized.toLowerCase() !== cfg.recipient.toLowerCase() || email.email.toLowerCase() !== cfg.recipient.toLowerCase())
        throw new AppError("FORBIDDEN","This local release is restricted to the configured test inbox.",403);
      const now = new Date();
      const latest = await tx.identitySecurityChallenge.findFirst({where:{userId:auth.userId,kind:KIND},orderBy:{createdAt:"desc"}});
      if (latest && now.getTime()-latest.createdAt.getTime()<COOLDOWN)
        throw new AppError("CONFLICT","Wait 60 seconds before requesting another code.",409);
      const count = await tx.identitySecurityChallenge.count({where:{userId:auth.userId,kind:KIND,createdAt:{gte:new Date(+now-3600_000)}}});
      if (count>=5) throw new AppError("CONFLICT","Too many requests. Try again later.",409);
      await tx.identitySecurityChallenge.updateMany({where:{userId:auth.userId,kind:KIND,consumedAt:null},data:{consumedAt:now}});
      const payload = {nonce:randomUUID(),emailId:email.id,normalized:email.normalized,sessionId:auth.sessionId,attempts:0,sent:false};
      const challenge = await tx.identitySecurityChallenge.create({data:{userId:auth.userId,kind:KIND,challengeHash:digest(cfg.secret,auth.userId,payload,code),payload,expiresAt:new Date(+now+TTL)}});
      await record(tx,req,auth.userId,email.id,"bazid.email.verification.requested");
      return {id:challenge.id,email:email.email,payload};
    });
    if (!issued) return {verified:true};
    try {
      await sendResendEmail({to:cfg.recipient,subject:"Verify your BazID email",text:`Your BazID verification code is ${code}. It expires in 5 minutes. Do not share this code. If you did not request it, ignore this message.`,idempotencyKey:`bazid-email/${issued.id}`});
    } catch {
      await db.identitySecurityChallenge.updateMany({where:{id:issued.id,consumedAt:null},data:{consumedAt:new Date()}});
      throw new AppError("PROVIDER_UNAVAILABLE","Email could not be sent. Check the local sender configuration and try again after 60 seconds.",503);
    }
    const result=await db.identitySecurityChallenge.updateMany({where:{id:issued.id,consumedAt:null,expiresAt:{gt:new Date()}},data:{payload:{...issued.payload,sent:true}}});
    if(result.count!==1) throw new AppError("CONFLICT","This code is no longer active. Request a new one.",409);
    return {sent:true,expiresInSeconds:300,resendAfterSeconds:60};
  });

  app.post("/v1/bazid/email-verification/confirm", {config:{rateLimit:{max:20,timeWindow:"15 minutes"}}}, async req => {
    const auth = await browserAuth(req,true);
    const cfg = configured();
    const {code} = z.object({code:z.string().regex(/^\d{6}$/)}).strict().parse(req.body);
    // Return an outcome from the transaction so failed attempts remain committed.
    const outcome = await db.$transaction(async tx => {
      await lock(tx,auth.userId);
      const email = await primary(tx,auth.userId);
      if (email.verifiedAt) return "verified";
      if (email.normalized.toLowerCase() !== cfg.recipient.toLowerCase() || email.email.toLowerCase() !== cfg.recipient.toLowerCase()) return "invalid";
      const row = await tx.identitySecurityChallenge.findFirst({where:{userId:auth.userId,kind:KIND,consumedAt:null},orderBy:{createdAt:"desc"}});
      if (!row || row.expiresAt<=new Date()) return "expired";
      const parsed=payloadSchema.safeParse(row.payload);
      if(!parsed.success) return "invalid";
      const p=parsed.data;
      if (!p.sent || p.sessionId!==auth.sessionId || p.emailId!==email.id || p.normalized!==email.normalized) return "invalid";
      if (p.attempts>=MAX_ATTEMPTS) return "expired";
      if (!matches(row.challengeHash,digest(cfg.secret,auth.userId,p,code))) {
        const attempts=p.attempts+1;
        await tx.identitySecurityChallenge.update({where:{id:row.id},data:{payload:{...p,attempts},...(attempts>=MAX_ATTEMPTS?{consumedAt:new Date()}:{})}});
        return "invalid";
      }
      const now=new Date();
      const updated=await tx.userEmail.updateMany({where:{id:email.id,userId:auth.userId,isPrimary:true,normalized:email.normalized,verifiedAt:null},data:{verifiedAt:now}});
      if(updated.count!==1) return "invalid";
      await tx.identitySecurityChallenge.update({where:{id:row.id},data:{consumedAt:now}});
      await record(tx,req,auth.userId,email.id,"bazid.email.verified");
      // Do not change KYC/financial verification levels or grant any roles.
      return "verified";
    });
    if(outcome!=="verified") throw new AppError("CONFLICT",outcome==="expired"?"Code expired or attempts exhausted. Request a new code.":"Invalid code or verification session.",409);
    return {verified:true};
  });
}
