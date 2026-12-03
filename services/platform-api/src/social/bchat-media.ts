// BCHAT_V4_0_2_TYPECHECK_HOTFIX
import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {mkdir,stat,unlink,rename,truncate} from 'node:fs/promises';
import {createReadStream,createWriteStream} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {Transform,type Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {db,bad,json,doc,createDoc,info,meta,state,checkPair} from './bchat-store.js';
import {requireSocialAuth,excludedUserIds} from './common.js';
import {readyAsset as providerReady,ownedReadyAsset as providerOwned,mediaUrl as providerUrl,serializeAsset,type ReadyMediaAsset} from '../media/access.js';
export {serializeAsset};
type FileData={name:string;contentType:string;byteSize:number;status:'RESERVED'|'WRITING'|'UPLOADING'|'READY';sha256?:string;uploadedBytes?:number};
const root=()=>resolve(process.env.BCHAT_UPLOAD_DIR??'data/bchat-uploads');
const local=(id:string)=>/^bcfile_[a-f0-9-]{36}$/.test(id);
const legacyMax=250*1024*1024;
const fileMax=2*1024*1024*1024;
const chunkMax=8*1024*1024;

function pathname(id:string){if(!local(id))throw bad('Invalid file identifier');return resolve(root(),id);}
export async function readyAsset(assetId:string):Promise<ReadyMediaAsset>{
 if(!local(assetId))return providerReady(assetId);const r=await db.bChatRecord.findUnique({where:{id:assetId}});const d=r?.data as unknown as FileData;
 if(!r||r.kind!=='FILE'||d?.status!=='READY')throw bad('File unavailable',404);
 return {id:assetId,ownerUserId:r.ownerUserId,objectKey:'bchat-local/'+assetId,mediaType:d.contentType.split('/')[0]??'FILE',contentType:d.contentType,byteSize:BigInt(d.byteSize),status:'READY',visibility:'PRIVATE'};
}
export async function ownedReadyAsset(userId:string,assetId:string,prefixes?:string[]){
 if(!local(assetId))return providerOwned(userId,assetId,prefixes);
 await db.$transaction(async tx=>{await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${assetId}))`;const row=await tx.bChatRecord.findUnique({where:{id:assetId}}),d=row?.data as unknown as FileData;if(row?.kind!=='FILE'||d.status!=='READY')throw bad('File unavailable',404);if(row.ownerUserId!==userId)throw bad('You do not own this file',403);if(prefixes&&!prefixes.some(p=>d.contentType.startsWith(p)))throw bad('Unsupported media type');await tx.bChatRecord.update({where:{id:assetId},data:{version:{increment:1}}});});return readyAsset(assetId);
}
export async function reserveLocalFile(userId:string,p:{name:string;contentType:string;byteSize:number}){
 const assetId='bcfile_'+crypto.randomUUID();await db.$transaction(async tx=>{await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'bchat-quota:'+userId}))`;const totals=await tx.$queryRaw<Array<{bytes:bigint}>>`SELECT COALESCE(SUM(COALESCE((data->>'byteSize')::bigint,0)),0)::bigint AS bytes FROM "BChatRecord" WHERE kind='FILE' AND "ownerUserId"=${userId}`;const configured=Number(process.env.BCHAT_QUOTA_BYTES??10*1024**3),quota=Number.isFinite(configured)&&configured>=fileMax?configured:10*1024**3;if(Number(totals[0]?.bytes??0)+p.byteSize>quota)throw bad('Your BChat upload allowance has been reached. Review Storage Intelligence.',413);await tx.bChatRecord.create({data:{id:assetId,kind:'FILE',ownerUserId:userId,data:json({...p,status:'RESERVED'})}});});return assetId;
}
export function mediaUrl(asset:ReadyMediaAsset,expiresSeconds=300){
 if(!local(asset.id))return providerUrl(asset,expiresSeconds);
 const base=(process.env.BCHAT_PUBLIC_API_URL??'http://localhost:4000').replace(/\/$/,'');return base+'/v1/bchat/v2/files/'+asset.id;
}
export async function makePrivate(asset:ReadyMediaAsset){if(!local(asset.id))await db.mediaAsset.update({where:{id:asset.id},data:{visibility:'PRIVATE'}});}
export async function viewOnceUrl(asset:ReadyMediaAsset,userId:string){if(!local(asset.id))return providerUrl(asset,30);const token=crypto.randomUUID();await createDoc('MEDIA_VIEW',userId,{},asset.id,[],new Date(Date.now()+30000),token);return mediaUrl(asset)+'?view='+token;}
async function allowedFile(assetId:string,userId:string,view?:string){
 const row=await db.bChatRecord.findUnique({where:{id:assetId}});if(!row||row.kind!=='FILE')return false;
 if(row.ownerUserId===userId)return true;
 const messages=await db.chatMessage.findMany({where:{assetId,deletedAt:null,conversation:{participants:{some:{userId}}}},include:{conversation:{include:{participants:{where:{userId},select:{joinedAt:true}}}}},take:500});
 for(const m of messages){const g=await info(m.conversationId);const joined=m.conversation.participants[0]?.joinedAt;if(g&&g.type!=='direct'&&joined&&m.createdAt<joined)continue;const d=await meta(m.id);if(d?.expiresAt&&Date.parse(d.expiresAt)<=Date.now())continue;
  if(d?.viewOnce){if(view){const token=await db.bChatRecord.findUnique({where:{id:view}});if(token?.kind==='MEDIA_VIEW'&&token.ownerUserId===userId&&token.scopeId===assetId&&token.expiresAt&&token.expiresAt>new Date())return true;}continue;}
  return true;
 }
 const blocked=await excludedUserIds(userId);if(blocked.includes(row.ownerUserId))return false;
 const statuses=await db.bChatRecord.findMany({where:{kind:'STATUS',ownerUserId:row.ownerUserId,expiresAt:{gt:new Date()},data:{path:['assetId'],equals:assetId}},take:100});
 for(const r of statuses){const d=r.data as {audience:string;audienceIds:string[];contactIds:string[]};if(d.audience==='only'?d.audienceIds.includes(userId):d.contactIds.includes(userId)&&(d.audience!=='except'||!d.audienceIds.includes(userId)))return true;}
 const posts=await db.bChatRecord.findMany({where:{kind:'CHANNEL_POST',data:{path:['assetId'],equals:assetId}},select:{scopeId:true},take:100});
 for(const p of posts){const c=p.scopeId?await db.bChatRecord.findUnique({where:{id:p.scopeId}}):null;if(c?.kind==='CHANNEL'&&!blocked.includes(c.ownerUserId))return true;}
 const profiles=await db.bChatRecord.findMany({where:{kind:'PROFILE',data:{path:['avatarAssetId'],equals:assetId}},take:5});
 for(const p of profiles){const s=await state(p.ownerUserId);if(s.prefs.photo==='everyone'||s.prefs.photo==='contacts'&&s.contacts.some(c=>c.userId===userId))return true;}
 const groups=await db.bChatRecord.findMany({where:{kind:'GROUP',data:{path:['avatarAssetId'],equals:assetId}},select:{scopeId:true},take:10});for(const g of groups){if(g.scopeId&&await db.chatParticipant.findUnique({where:{conversationId_userId:{conversationId:g.scopeId,userId}}}))return true;}
 return false;
}
/** Cleanup only unreferenced, hour-old local uploads; active reservations are retained. */
export async function cleanupOwnUploads(userId:string,minAgeMs=3600000){
 const cutoff=new Date(Date.now()-minAgeMs),rows=await db.bChatRecord.findMany({where:{kind:'FILE',ownerUserId:userId,updatedAt:{lt:cutoff}},take:2000});let removed=0,bytes=0;
 for(const candidate of rows){const result=await db.$transaction(async tx=>{await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${candidate.id}))`;const row=await tx.bChatRecord.findUnique({where:{id:candidate.id}});if(!row||row.ownerUserId!==userId||row.updatedAt>=cutoff)return null;const data=row.data as unknown as FileData;
  if((data.status==='WRITING'||data.status==='UPLOADING')&&Date.now()-row.updatedAt.getTime()<7*86400_000)return null;
  if(await tx.chatMessage.count({where:{assetId:row.id,deletedAt:null}}))return null;
  const protectedRecords=await tx.bChatRecord.findMany({where:{kind:{in:['BCHAT_ENCRYPTED_BACKUP','BCHAT_STICKER_PACK','GROUP']}},select:{data:true}});if(protectedRecords.some(r=>JSON.stringify(r.data).includes(row.id)))return null;
  if(await tx.bChatRecord.count({where:{OR:[{kind:{in:['PROFILE','CHANNEL']},data:{path:['avatarAssetId'],equals:row.id}},{kind:'CHANNEL_POST',data:{path:['assetId'],equals:row.id}},{kind:'STATUS',expiresAt:{gt:new Date()},data:{path:['assetId'],equals:row.id}}]}}))return null;
  await unlink(pathname(row.id)).catch(e=>{if(e.code!=='ENOENT')throw e;});await unlink(pathname(row.id)+'.partial').catch(e=>{if(e.code!=='ENOENT')throw e;});await tx.bChatRecord.delete({where:{id:row.id}});return data.byteSize;});if(result!==null){removed++;bytes+=result;}
 }return {removed,bytes};
}
export async function bchatMediaRoutes(app:FastifyInstance){
 // Stream uploads and resumable chunks rather than buffering large files into server memory.
 // BCHAT_FULL_2026_V400_RESUMABLE_UPLOADS
 if(!app.hasContentTypeParser('application/octet-stream'))app.addContentTypeParser('application/octet-stream',(request,payload,done)=>done(null,payload));
 app.post('/v1/bchat/v2/uploads/cleanup',async req=>{const {userId}=await requireSocialAuth(req);return cleanupOwnUploads(userId);});
 app.post('/v1/bchat/v2/uploads',{config:{rateLimit:{max:30,timeWindow:'1 minute'}}},async(req,reply)=>{const {userId}=await requireSocialAuth(req);const p=z.object({name:z.string().trim().min(1).max(240),contentType:z.string().max(160).regex(/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i),byteSize:z.number().int().min(1).max(fileMax)}).strict().parse(req.body);
  const assetId=await reserveLocalFile(userId,p);return reply.code(201).send({id:assetId,uploadUrl:'/v1/bchat/v2/uploads/'+assetId+'/content',chunkUrl:'/v1/bchat/v2/uploads/'+assetId+'/chunk',statusUrl:'/v1/bchat/v2/uploads/'+assetId+'/status',chunkSize:chunkMax,maxFileSize:fileMax});
 });

 app.get('/v1/bchat/v2/uploads/:assetId/status',async req=>{const {userId}=await requireSocialAuth(req);const {assetId}=z.object({assetId:z.string().regex(/^bcfile_[a-f0-9-]{36}$/)}).parse(req.params);const row=await db.bChatRecord.findUnique({where:{id:assetId}});if(!row||row.kind!=='FILE'||row.ownerUserId!==userId)throw bad('Upload not found',404);const d=row.data as unknown as FileData;const partial=await stat(pathname(assetId)+'.partial').catch(()=>null);const ready=await stat(pathname(assetId)).catch(()=>null);const uploaded=d.status==='READY'?d.byteSize:Math.min(d.byteSize,Number(partial?.size??d.uploadedBytes??0));return {id:assetId,status:d.status,uploadedBytes:uploaded,byteSize:d.byteSize,complete:!!ready&&d.status==='READY',chunkSize:chunkMax};});
 app.put('/v1/bchat/v2/uploads/:assetId/chunk',{bodyLimit:chunkMax,config:{rateLimit:{max:300,timeWindow:'1 minute'}}},async(req,reply)=>{
  const {userId}=await requireSocialAuth(req);const {assetId}=z.object({assetId:z.string().regex(/^bcfile_[a-f0-9-]{36}$/)}).parse(req.params);
  const offset=Number(req.headers['x-upload-offset']);if(!Number.isSafeInteger(offset)||offset<0)throw bad('A valid upload offset is required');
  return db.$transaction(async tx=>{
   // All API instances using the shared volume serialize the same upload, including finalization.
   await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${assetId}))`;
   const row=await tx.bChatRecord.findUnique({where:{id:assetId}});if(!row||row.kind!=='FILE'||row.ownerUserId!==userId)throw bad('Upload not found',404);const d=row.data as unknown as FileData;
   if(d.status==='READY')return {id:assetId,status:'READY',uploadedBytes:d.byteSize,byteSize:d.byteSize};
   if(!['RESERVED','UPLOADING'].includes(d.status))throw bad('Upload is unavailable',409);
   await mkdir(root(),{recursive:true,mode:0o700});const partial=pathname(assetId)+'.partial',finalFile=pathname(assetId),completed=await stat(finalFile).catch(()=>null);
   if(completed&&completed.size===d.byteSize){const hash=createHash('sha256');for await(const b of createReadStream(finalFile))hash.update(b as Buffer);await tx.bChatRecord.update({where:{id:assetId},data:{data:json({...d,status:'READY',uploadedBytes:d.byteSize,sha256:hash.digest('hex')}),version:{increment:1}}});return {id:assetId,status:'READY',uploadedBytes:d.byteSize,byteSize:d.byteSize};}
   const actual=(await stat(partial).catch(()=>null))?.size??0;
   if(offset!==actual)return reply.code(409).send({error:{message:'Resume from the committed server offset'},uploadedBytes:actual});
   const staged=pathname(assetId)+'.chunk-'+crypto.randomUUID();let received=0;const meter=new Transform({transform(chunk,encoding,callback){received+=chunk.length;callback(received>chunkMax||offset+received>d.byteSize?bad('Chunk exceeds the declared file size',413):null,chunk);}});
   try{
    const stream=req.body as Readable;if(!stream||typeof stream.pipe!=='function')throw bad('Use application/octet-stream for chunks');await pipeline(stream,meter,createWriteStream(staged,{flags:'wx',mode:0o600}));
    if(!received)throw bad('Upload chunk is empty');const next=actual+received;
    if(req.headers['x-upload-final']==='true'&&next!==d.byteSize)throw bad('Final chunk does not match the declared file size');
    try{await pipeline(createReadStream(staged),createWriteStream(partial,{flags:'a',mode:0o600}));}catch(e){await truncate(partial,actual).catch(()=>{});throw e;}
    if(next===d.byteSize){const hash=createHash('sha256');for await(const b of createReadStream(partial))hash.update(b as Buffer);await rename(partial,finalFile);await tx.bChatRecord.update({where:{id:assetId},data:{data:json({...d,status:'READY',uploadedBytes:next,sha256:hash.digest('hex')}),version:{increment:1}}});return {id:assetId,status:'READY',uploadedBytes:next,byteSize:d.byteSize};}
    await tx.bChatRecord.update({where:{id:assetId},data:{data:json({...d,status:'UPLOADING',uploadedBytes:next}),version:{increment:1}}});return {id:assetId,status:'UPLOADING',uploadedBytes:next,byteSize:d.byteSize};
   }finally{await unlink(staged).catch(()=>{});}
  },{maxWait:10_000,timeout:900_000});
 });
 app.delete('/v1/bchat/v2/uploads/:assetId',async req=>{const {userId}=await requireSocialAuth(req);const {assetId}=z.object({assetId:z.string().regex(/^bcfile_[a-f0-9-]{36}$/)}).parse(req.params);return db.$transaction(async tx=>{await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${assetId}))`;const row=await tx.bChatRecord.findFirst({where:{id:assetId,kind:'FILE',ownerUserId:userId}});if(!row)throw bad('Upload not found',404);const d=row.data as unknown as FileData;if(d.status==='READY')throw bad('Completed attachments are managed from Storage Intelligence',409);await unlink(pathname(assetId)+'.partial').catch(e=>{if(e.code!=='ENOENT')throw e;});await tx.bChatRecord.delete({where:{id:assetId}});return {cancelled:true};});});
 app.put('/v1/bchat/v2/uploads/:assetId/content',{bodyLimit:legacyMax,config:{rateLimit:{max:30,timeWindow:'1 minute'}}},async req=>{const {userId}=await requireSocialAuth(req);const {assetId}=z.object({assetId:z.string().regex(/^bcfile_[a-f0-9-]{36}$/)}).parse(req.params);const row=await db.bChatRecord.findUnique({where:{id:assetId}});if(!row||row.kind!=='FILE'||row.ownerUserId!==userId)throw bad('Upload not found',404);const d=row.data as unknown as FileData;if(d.byteSize>legacyMax)throw bad('Large files use the resumable upload endpoint',409);if(d.status!=='RESERVED')throw bad('This upload was already started',409);
  const locked=await db.bChatRecord.updateMany({where:{id:assetId,version:row.version},data:{data:json({...d,status:'WRITING'}),version:{increment:1}}});if(!locked.count)throw bad('Another upload is in progress',409);
  await mkdir(root(),{recursive:true,mode:0o700});const partial=pathname(assetId)+'.partial';let total=0;const hash=createHash('sha256');const meter=new Transform({transform(chunk,encoding,callback){total+=chunk.length;if(total>d.byteSize||total>legacyMax){callback(bad('Upload exceeds the declared size',413));return;}hash.update(chunk);callback(null,chunk);}});
  try{const stream=req.body as Readable;if(!stream||typeof stream.pipe!=='function')throw bad('Upload content must use application/octet-stream');await pipeline(stream,meter,createWriteStream(partial,{flags:'wx',mode:0o600}));if(total!==d.byteSize)throw bad('Upload size differs from its reservation');await rename(partial,pathname(assetId));await db.bChatRecord.update({where:{id:assetId},data:{data:json({...d,status:'READY',sha256:hash.digest('hex')}),version:{increment:1}}});return {id:assetId,status:'READY'};}catch(e){await unlink(partial).catch(()=>{});await db.bChatRecord.deleteMany({where:{id:assetId}});throw e;}
 });
 app.get('/v1/bchat/v2/files/:assetId',async(req,reply)=>{const {userId}=await requireSocialAuth(req);const {assetId}=z.object({assetId:z.string().regex(/^bcfile_[a-f0-9-]{36}$/)}).parse(req.params);const {view}=z.object({view:z.string().uuid().optional()}).parse(req.query);if(!await allowedFile(assetId,userId,view))throw bad('File not found',404);const r=await doc<FileData>(assetId);if(!r||r.status!=='READY')throw bad('File not found',404);const file=pathname(assetId);const fileStat=await stat(file).catch(()=>null);if(!fileStat)throw bad('File not found',404);
  const displayType=/^(image\/(png|jpeg|webp|gif)|audio\/[a-z0-9.+-]+|video\/[a-z0-9.+-]+)$/i.test(r.contentType)?r.contentType:'application/octet-stream';reply.header('content-type',displayType);reply.header('x-content-type-options','nosniff');reply.header('cache-control','private, no-store');reply.header('accept-ranges','bytes');reply.header('content-disposition',`${displayType==='application/octet-stream'?'attachment':'inline'}; filename*=UTF-8''${encodeURIComponent(r.name)}`);
  const range=req.headers.range;if(range){const match=/^bytes=(\d+)-(\d*)$/.exec(range);if(!match)return reply.code(416).header('content-range',`bytes */${r.byteSize}`).send();const start=Number(match[1]);const end=match[2]?Math.min(Number(match[2]),r.byteSize-1):r.byteSize-1;if(start>=r.byteSize||start>end)return reply.code(416).header('content-range',`bytes */${r.byteSize}`).send();reply.code(206).header('content-range',`bytes ${start}-${end}/${r.byteSize}`).header('content-length',end-start+1);return reply.send(createReadStream(file,{start,end}));}
  reply.header('content-length',r.byteSize);return reply.send(createReadStream(file));
 });
}
