import {createHash} from 'node:crypto';
import type {FastifyInstance,FastifyRequest} from 'fastify';
import {z} from 'zod';
import {db} from '@bazaara/db';
import {requireAuth,requireNativeScope} from '../auth.js';
import {requirePermission} from '../authorization.js';
import {AppError} from '../errors.js';
import {env} from '../config.js';
import {privateBucket,writePrivate,readPrivate} from './private-media.js';
import {driveCommand} from './finance.js';
import {imageSignature,SUPPORT_IMAGE_LIMIT} from './support-policy.js';
import {selfieSubmit,photoReview,id} from './program-policy.js';
const key=(req:FastifyRequest)=>z.string().min(8).max(120).regex(/^[A-Za-z0-9_-]+$/).parse(req.headers['idempotency-key']);
async function photoAuth(req:FastifyRequest){const auth=await requireAuth(req);if(auth.channel==='NATIVE')requireNativeScope(auth,auth.scopes?.includes('drive.rider')?'drive.rider':'drive.driver');return auth;}
function view(row:any){return{status:row?.status??'NOT_SUBMITTED',version:row?.version??0,hasApprovedPhoto:Boolean(row?.approvedAssetId),hasPendingPhoto:Boolean(row?.pendingAssetId),submittedAt:row?.submittedAt??null,reviewReason:row?.reviewReason??null};}
async function image(userId:string,pending:boolean){
 const row=await db.driveProfilePhoto.findUnique({where:{userId}}),assetId=pending?row?.pendingAssetId:row?.approvedAssetId;
 if(!assetId)throw new AppError('NOT_FOUND','Profile photo not found.',404);
 const prefixes = [{ objectKey: { startsWith: 'drive-profile/'+userId+'/' } }];
 if (!pending) prefixes.push({ objectKey: { startsWith: 'drive-verification/'+userId+'/' } });
 const asset=await db.mediaAsset.findFirst({where:{id:assetId,ownerUserId:userId,status:'READY',visibility:'PRIVATE',OR:prefixes}});
 if(!asset)throw new AppError('NOT_FOUND','Profile photo not found.',404);
 if(asset.objectKey.startsWith('drive-verification/')&&asset.objectKey.split('/')[3]!=='SELFIE_FRONT')throw new AppError('NOT_FOUND','Profile photo not found.',404);
 const bytes=await readPrivate(asset.bucket,asset.objectKey);
 if(bytes.length!==Number(asset.byteSize)||!imageSignature(bytes,asset.contentType)||createHash('sha256').update(bytes).digest('hex')!==asset.checksumSha256)throw new AppError('PROVIDER_UNAVAILABLE','Profile photo could not be verified.',503);
 return{contentType:asset.contentType,data:bytes.toString('base64')};
}
export async function drivePhotoRoutes(app:FastifyInstance){
 app.get('/v1/drive/profile/photo',async req=>{const auth=await photoAuth(req);return{photo:view(await db.driveProfilePhoto.findUnique({where:{userId:auth.userId}}))};});
 app.get('/v1/drive/profile/photo/image',async req=>{const auth=await photoAuth(req);return image(auth.userId,false);});
 app.post('/v1/drive/profile/photo',{bodyLimit:6*1024*1024,config:{rateLimit:{max:5,timeWindow:'10 minutes'}}},async req=>{
  const auth=await photoAuth(req),input=selfieSubmit.parse(req.body),captured=new Date(input.capturedAt).getTime();
  if(captured<Date.now()-15*60000||captured>Date.now()+60000)throw new AppError('BAD_REQUEST','Take a new selfie before submitting.',400);
  const bytes=Buffer.from(input.data,'base64');
  if(input.data.length%4!==0||bytes.length>SUPPORT_IMAGE_LIMIT||!imageSignature(bytes,input.contentType))throw new AppError('BAD_REQUEST','Take a valid JPEG, PNG or WebP selfie up to 4 MB.',400);
  const objectKey='drive-profile/'+auth.userId+'/'+input.uploadId,checksum=createHash('sha256').update(bytes).digest('hex');
  const asset=await db.mediaAsset.upsert({where:{objectKey},create:{ownerUserId:auth.userId,bucket:privateBucket(),objectKey,mediaType:'IMAGE',contentType:input.contentType,byteSize:BigInt(bytes.length),checksumSha256:checksum,visibility:'PRIVATE',variants:{purpose:'DRIVE_PROFILE_SELFIE'}},update:{}});
  if(asset.ownerUserId!==auth.userId||asset.checksumSha256!==checksum||asset.contentType!==input.contentType)throw new AppError('IDEMPOTENCY_CONFLICT','This upload identifier belongs to another image.',409);
  if(asset.status!=='READY'){await writePrivate(asset.bucket,objectKey,bytes,input.contentType);await db.mediaAsset.update({where:{id:asset.id},data:{status:'READY'}});}
  return driveCommand({actorId:auth.userId,scope:'drive.profile.selfie',key:key(req),payload:{...input,data:checksum},execute:async tx=>{
   const old=await tx.driveProfilePhoto.findUnique({where:{userId:auth.userId}});
   if((old?.version??0)!==input.version)throw new AppError('CONFLICT','Your profile photo changed. Reload its status before retrying.',409);
   const row=await tx.driveProfilePhoto.upsert({where:{userId:auth.userId},create:{userId:auth.userId,pendingAssetId:asset.id,status:'PENDING_REVIEW',version:1,submittedAt:new Date()},update:{pendingAssetId:asset.id,status:'PENDING_REVIEW',version:{increment:1},submittedAt:new Date(),reviewReason:null}});
   return{photo:view(row)};
  }});
 });
 app.get('/v1/admin/drive/profile-photos',async req=>{
  await requirePermission(req,'operations.mobility.manage');
  const rows=await db.driveProfilePhoto.findMany({where:{status:'PENDING_REVIEW'},include:{user:{select:{displayName:true}}},orderBy:{submittedAt:'asc'},take:100});
  return{photos:rows.map(row=>({userId:row.userId,displayName:row.user.displayName||'Drive member',...view(row)}))};
 });
 app.get('/v1/admin/drive/profile-photos/:id/image',async req=>{
  await requirePermission(req,'operations.mobility.manage');return image(z.object({id}).strict().parse(req.params).id,true);
 });
 app.post('/v1/admin/drive/profile-photos/:id/review',async req=>{
  const auth=await requirePermission(req,'operations.mobility.manage'),userId=z.object({id}).strict().parse(req.params).id,input=photoReview.parse(req.body);
  return driveCommand({actorId:auth.userId,scope:'drive.profile.review.'+userId,key:key(req),payload:input,execute:async tx=>{
   const row=await tx.driveProfilePhoto.findUnique({where:{userId}});
   if(!row||row.status!=='PENDING_REVIEW'||!row.pendingAssetId||row.version!==input.version)throw new AppError('CONFLICT','This selfie changed or was already reviewed. Reload the queue.',409);
   const asset=await tx.mediaAsset.findFirst({where:{id:row.pendingAssetId,ownerUserId:userId,status:'READY',visibility:'PRIVATE',objectKey:{startsWith:'drive-profile/'+userId+'/'}}});
   if(!asset)throw new AppError('CONFLICT','The submitted private selfie is unavailable.',409);
   await tx.driveProfilePhoto.update({where:{userId},data:{...(input.decision==='APPROVED'?{approvedAssetId:row.pendingAssetId}:{}),pendingAssetId:null,status:input.decision,version:{increment:1},reviewedAt:new Date(),reviewedBy:auth.userId,reviewReason:input.reason}});
   await tx.auditLog.create({data:{actorUserId:auth.userId,action:'drive.profile.photo.review',resourceType:'DriveProfilePhoto',resourceId:userId,metadata:{decision:input.decision,reason:input.reason,version:input.version}}});
   // Photo approval does not elevate BazID identity/KYC verification.
   return{reviewed:true};
  }});
 });
}
