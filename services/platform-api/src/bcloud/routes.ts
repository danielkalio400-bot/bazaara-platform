// BAZID_BCLOUD_BULK01: real server-side quota, private S3 uploads and account-scoped reads.
import crypto from "node:crypto";
import type { FastifyInstance } from "fastify";
import { Prisma, db } from "@bazaara/db";
import { z } from "zod";
import { requireAuth } from "../auth.js";
import { AppError } from "../errors.js";
import { audit } from "../audit.js";
import { FREE_QUOTA_BYTES, INTENT_LIFETIME_MS, MAX_SINGLE_UPLOAD_BYTES, storageSummary } from "./policy.js";
import { deleteStoredObject, signDownload, signUpload, storageIsConfigured, verifyUpload } from "./object-store.js";

const objectId = z.object({ id: z.string().uuid() });
const intentInput = z.object({
  fileName: z.string().trim().min(1).max(200).refine(v => !/[\\/\u0000-\u001f]/.test(v), "Invalid file name"),
  sizeBytes: z.number().int().positive().max(MAX_SINGLE_UPLOAD_BYTES),
  contentType: z.string().min(1).max(120).regex(/^[\w.+-]+\/[\w.+-]+$/),
  category: z.enum(["FILE", "PHOTO", "BACKUP", "MAIL_ATTACHMENT"]).default("FILE"),
});

async function authenticatedAccount(request: any, create = true) {
  const auth = await requireAuth(request);
  // Contact verification is checked by the server, never trusted from browser input.
  const verifiedEmail = await db.userEmail.findFirst({
    where: {userId: auth.userId, verifiedAt: {not: null}}, select: { id: true },
  });
  if (!verifiedEmail) return {auth, account: null, eligible: false as const};
  const account = create ? await db.bCloudAccount.upsert({
    where: {userId: auth.userId}, update: {},
    create: {userId: auth.userId, tier: "FREE", quotaBytes: FREE_QUOTA_BYTES},
  }) : await db.bCloudAccount.findUnique({where:{userId:auth.userId}});
  return {auth, account, eligible: true as const};
}
async function requiredAccount(request: any) {
  const result = await authenticatedAccount(request);
  if (!result.account || !result.eligible) throw new AppError("VERIFICATION_REQUIRED", "Verify your BazID email to use BCloud", 403);
  return {auth:result.auth, account:result.account};
}

async function expireStaleIntents(accountId: string) {
  const stale = await db.bCloudUpload.findMany({ where: {accountId, status:"PENDING", expiresAt:{lt:new Date()}},
    select:{id:true, sizeBytes:true}});
  for (const row of stale) {
    await db.$transaction(async tx => {
      const updated = await tx.bCloudUpload.updateMany({where:{id:row.id,status:"PENDING"}, data:{status:"EXPIRED"}});
      if (updated.count) await tx.bCloudAccount.update({where:{id:accountId},data:{reservedBytes:{decrement:row.sizeBytes}}});
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }
}

export async function bCloudRoutes(app: FastifyInstance) {
  app.get("/v1/bcloud/me", async request => {
    const {account,eligible} = await authenticatedAccount(request);
    if (!account) return {eligible, tier:null, storageConfigured:storageIsConfigured(), summary:null};
    await expireStaleIntents(account.id);
    const fresh = await db.bCloudAccount.findUniqueOrThrow({where:{id:account.id}});
    return {eligible:true,tier:fresh.tier,storageConfigured:storageIsConfigured(),summary:storageSummary(fresh)};
  });

  app.get("/v1/bcloud/objects", async request => {
    const {account} = await requiredAccount(request);
    const objects = await db.bCloudObject.findMany({where:{accountId:account.id},orderBy:{createdAt:"desc"},take:100,
      select:{id:true,fileName:true,category:true,contentType:true,sizeBytes:true,createdAt:true}});
    return {objects:objects.map(o => ({...o,sizeBytes:o.sizeBytes.toString()}))};
  });

  app.post("/v1/bcloud/upload-intents", {config:{rateLimit:{max:30,timeWindow:"15 minutes"}}}, async request => {
    const {auth,account} = await requiredAccount(request);
    const input = intentInput.parse(request.body);
    if (!storageIsConfigured()) throw new AppError("STORAGE_UNAVAILABLE","BCloud storage is not connected",503);
    await expireStaleIntents(account.id);
    const uploadId = crypto.randomUUID();
    const key = `bazid/${auth.userId}/objects/${uploadId}`;
    const signedUrl = await signUpload(key,input.contentType);
    const bytes = BigInt(input.sizeBytes);
    await db.$transaction(async tx => {
      // Atomic quota reservation: concurrent uploads cannot both exceed the allowance.
      const reserved = await tx.$executeRaw`
        UPDATE "BCloudAccount" SET "reservedBytes" = "reservedBytes" + ${bytes}, "updatedAt" = NOW()
        WHERE id = ${account.id} AND "usedBytes" + "reservedBytes" + ${bytes} <= "quotaBytes"`;
      if (reserved !== 1) throw new AppError("STORAGE_QUOTA_EXCEEDED","Not enough BCloud storage available",409);
      await tx.bCloudUpload.create({data:{id:uploadId,accountId:account.id,storageKey:key,
        fileName:input.fileName,contentType:input.contentType,category:input.category,sizeBytes:bytes,
        status:"PENDING",expiresAt:new Date(Date.now()+INTENT_LIFETIME_MS)}});
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    await audit({actorUserId:auth.userId,action:"bcloud.upload.requested",resourceType:"BCloudUpload",resourceId:uploadId,requestId:request.id});
    return {uploadId,uploadUrl:signedUrl,method:"PUT",headers:{"Content-Type":input.contentType},expiresInSeconds:900};
  });

  app.post("/v1/bcloud/uploads/:id/complete", async request => {
    const {auth,account} = await requiredAccount(request);
    const {id} = objectId.parse(request.params);
    const upload = await db.bCloudUpload.findFirst({where:{id,accountId:account.id}});
    if (!upload || upload.status!=="PENDING" || upload.expiresAt<=new Date())
      throw new AppError("UPLOAD_EXPIRED","Upload not found, already completed, or expired",409);
    const head = await verifyUpload(upload.storageKey);
    if (head.ContentLength === undefined || BigInt(head.ContentLength) !== upload.sizeBytes)
      throw new AppError("UPLOAD_SIZE_MISMATCH","Uploaded file size does not match reservation",409);
    const obj = await db.$transaction(async tx => {
      const claimed = await tx.bCloudUpload.updateMany({where:{id,status:"PENDING",expiresAt:{gt:new Date()}},data:{status:"COMPLETE"}});
      if (claimed.count!==1) throw new AppError("UPLOAD_EXPIRED","Upload was already completed or expired",409);
      const created = await tx.bCloudObject.create({data:{id,accountId:account.id,storageKey:upload.storageKey,
        bucket:process.env.BCLOUD_S3_BUCKET!,fileName:upload.fileName,contentType:upload.contentType,
        category:upload.category,sizeBytes:upload.sizeBytes}});
      await tx.bCloudAccount.update({where:{id:account.id},data:{reservedBytes:{decrement:upload.sizeBytes},usedBytes:{increment:upload.sizeBytes}}});
      return created;
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    await audit({actorUserId:auth.userId,action:"bcloud.object.created",resourceType:"BCloudObject",resourceId:obj.id,requestId:request.id});
    return {object:{id:obj.id,fileName:obj.fileName,sizeBytes:obj.sizeBytes.toString(),category:obj.category}};
  });

  app.get("/v1/bcloud/objects/:id/download", async request => {
    const {account} = await requiredAccount(request);
    const {id} = objectId.parse(request.params);
    const obj = await db.bCloudObject.findFirst({where:{id,accountId:account.id}});
    if (!obj) throw new AppError("NOT_FOUND","File not found",404);
    return {url:await signDownload(obj.storageKey,obj.fileName),expiresInSeconds:60};
  });

  app.delete("/v1/bcloud/objects/:id", async (request,reply) => {
    const {auth,account} = await requiredAccount(request);
    const {id} = objectId.parse(request.params);
    const obj = await db.bCloudObject.findFirst({where:{id,accountId:account.id}});
    if (!obj) return reply.code(204).send();
    // Delete the remote object before releasing quota. Retry is safe for S3 deletes.
    await deleteStoredObject(obj.storageKey);
    await db.$transaction(async tx => {
      const deleted = await tx.bCloudObject.deleteMany({where:{id,accountId:account.id}});
      if (deleted.count) await tx.bCloudAccount.update({where:{id:account.id},data:{usedBytes:{decrement:obj.sizeBytes}}});
    });
    await audit({actorUserId:auth.userId,action:"bcloud.object.deleted",resourceType:"BCloudObject",resourceId:id,requestId:request.id});
    return reply.code(204).send();
  });
}
