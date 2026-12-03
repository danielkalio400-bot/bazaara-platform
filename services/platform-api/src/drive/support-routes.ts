import {beginDriveResponseCycle} from './incident-response-cycle.js';
import {syncLinkedDriveIncident} from './incident-links.js';
import {driveIncidentTriageRoutes} from './incident-triage-routes.js';
import {createHash} from 'node:crypto';
import type {FastifyInstance,FastifyRequest} from 'fastify';
import {z} from 'zod';
import {db,Prisma} from '@bazaara/db';
import {requireAuth} from '../auth.js';
import {requirePermission} from '../authorization.js';
import {env} from '../config.js';
import {AppError} from '../errors.js';
import {presignObject} from '../media/s3-signing.js';
import {publishSupportLiveEvent} from '../support/live.js';
import {requireDriveDriverScope} from './access.js';
import {driveTransaction} from './transactions.js';
import {supportCreateSchema,supportMessageSchema,supportUploadSchema,SUPPORT_IMAGE_LIMIT,attachmentPath,attachmentIds,imageSignature,supportIncidentCategory} from './support-policy.js';

const idSchema=z.object({id:z.string().regex(/^[a-zA-Z0-9-]{1,100}$/)}).strict();
const closed=['RESOLVED','CLOSED'] as const;
const caseSelect={id:true,subject:true,description:true,status:true,priority:true,driveRideId:true,ledgerTransactionId:true,context:true,createdAt:true,lastActivityAt:true,
 messages:{where:{kind:{not:'INTERNAL' as const}},orderBy:[{createdAt:'asc' as const},{id:'asc' as const}],select:{id:true,kind:true,body:true,createdAt:true,attachmentUrls:true}},
} satisfies Prisma.SupportCaseSelect;
function customerCase(row:any){return {...row,messages:row.messages.filter((m:any)=>m.kind!=='INTERNAL').map(({attachmentUrls,...message}:any)=>({...message,attachments:attachmentIds(attachmentUrls).map(id=>({id}))})),context:row.context&&typeof row.context==='object'?Object.fromEntries(['topic','issue','subissue','role','articleId'].filter(k=>typeof row.context[k]==='string').map(k=>[k,row.context[k]])):null};}
async function readCase(userId:string,id:string){const row=await db.supportCase.findFirst({where:{id,userId,channel:'DRIVE'},select:caseSelect});if(!row)throw new AppError('NOT_FOUND','Drive support case not found.',404);return{case:customerCase(row)};}
function keyFor(request:FastifyRequest){const raw=request.headers['idempotency-key'];return z.string().min(8).max(120).regex(/^[a-zA-Z0-9_-]+$/).parse(raw);}
// The result and the support write commit together. A timeout or concurrent retry
// can replay this result without duplicating either a case or a customer reply.
async function mutate(userId:string,scope:string,key:string,payload:unknown,execute:(tx:Prisma.TransactionClient)=>Promise<{id:string}>){
 const requestHash=createHash('sha256').update(JSON.stringify(payload)).digest('hex');
 return driveTransaction(async tx=>{
  const where={scope_key_actorScope:{scope,key,actorScope:userId}},old=await tx.idempotencyRecord.findUnique({where});
  if(old){if(old.requestHash!==requestHash)throw new AppError('IDEMPOTENCY_CONFLICT','This request key belongs to a different support message.',409);if(old.responseBody)return old.responseBody as {id:string};throw new AppError('CONFLICT','Support request is processing. Retry with the same key.',409);}
  const result=await execute(tx);
  await tx.idempotencyRecord.create({data:{scope,key,actorScope:userId,actorId:userId,requestHash,responseCode:201,responseBody:result,expiresAt:new Date(Date.now()+30*86400000)}});
  return result;
 });
}
async function evidence(tx:Prisma.TransactionClient,userId:string,ids:string[]){
 if(new Set(ids).size!==ids.length)throw new AppError('BAD_REQUEST','Duplicate attachment.',400);
 if(ids.length){const found=await tx.mediaAsset.findMany({where:{id:{in:ids},ownerUserId:userId,status:'READY',visibility:'PRIVATE',objectKey:{startsWith:`drive-support/${userId}/`}},select:{id:true}});if(found.length!==ids.length)throw new AppError('NOT_FOUND','One of the support attachments is unavailable.',404);}
 return ids.map(attachmentPath);
}
function storageReady(){if(!env.MINIO_ENDPOINT||!env.MINIO_ACCESS_KEY||!env.MINIO_SECRET_KEY)throw new AppError('CONFIGURATION_REQUIRED','Evidence uploads are unavailable until private media storage is connected. You can send your report without a photo.',503);}
async function objectRequest(method:'GET'|'PUT',objectKey:string,body?:Buffer,contentType?:string){try{const response=await fetch(presignObject({method,objectKey,expiresSeconds:60}),{method,headers:contentType?{'content-type':contentType}:{},...(body?{body:new Uint8Array(body)}:{}),signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error('Storage request failed');return response;}catch{throw new AppError('PROVIDER_UNAVAILABLE','Private evidence storage could not be reached. Please retry.',503);}}

export async function driveSupportRoutes(app:FastifyInstance){
 await driveIncidentTriageRoutes(app);
 app.addHook('onSend',async(request,reply,payload)=>{if(request.url.startsWith('/v1/drive/support'))reply.header('cache-control','no-store');return payload;});
 app.get('/v1/drive/support/notifications',async request=>{
  const auth=await requireAuth(request);
  const cases=await db.supportCase.findMany({where:{userId:auth.userId,channel:'DRIVE'},select:{id:true},orderBy:{lastActivityAt:'desc'},take:100});
  if(!cases.length)return{notifications:[]};
  const rows=await db.notification.findMany({where:{userId:auth.userId,category:'SUPPORT',resourceType:'SupportCase',resourceId:{in:cases.map(row=>row.id)},readAt:null},select:{id:true,resourceId:true,createdAt:true},orderBy:{createdAt:'desc'},take:8});
  return{notifications:rows.map(row=>({id:row.id,caseId:row.resourceId,createdAt:row.createdAt}))};
 });
 app.post('/v1/drive/support/cases/:id/read',async request=>{
  const auth=await requireAuth(request),{id}=idSchema.parse(request.params);
  const input=z.object({messageCount:z.number().int().min(0).max(1000000),lastMessageId:z.string().regex(/^[a-zA-Z0-9-]{1,100}$/).nullable()}).strict().parse(request.body);
  return driveTransaction(async tx=>{
   if(!await tx.supportCase.findFirst({where:{id,userId:auth.userId,channel:'DRIVE'},select:{id:true}}))throw new AppError('NOT_FOUND','Drive support case not found.',404);
   const where={caseId:id,kind:{not:'INTERNAL' as const}};
   const [count,last]=await Promise.all([tx.supportMessage.count({where}),tx.supportMessage.findFirst({where,select:{id:true},orderBy:[{createdAt:'desc'},{id:'desc'}]})]);
   // Compare the observed conversation, not clocks: transaction-start times
   // and concurrent commits must not acknowledge a reply the user has not seen.
   if(count!==input.messageCount||(last?.id??null)!==input.lastMessageId)return{read:false,changed:true};
   await tx.notification.updateMany({where:{userId:auth.userId,category:'SUPPORT',resourceType:'SupportCase',resourceId:id,readAt:null},data:{readAt:new Date()}});return{read:true};
  });
 });
 app.get('/v1/drive/support/trips',async request=>{
  const auth=await requireAuth(request),q=z.object({role:z.enum(['RIDER','DRIVER']).default('RIDER'),cursor:z.string().max(100).optional()}).strict().parse(request.query);if(q.role==='DRIVER')requireDriveDriverScope(auth);
  // A cursor is also constrained to the current owner: it never becomes a way
  // to inspect a different rider's trip or to skip the ownership predicate.
  if(q.cursor&&!await db.driveRide.findFirst({where:{id:q.cursor,...(q.role==='DRIVER'?{driverUserId:auth.userId}:{riderUserId:auth.userId})},select:{id:true}}))throw new AppError('NOT_FOUND','Trip cursor not found.',404);
  const rows=await db.driveRide.findMany({where:q.role==='DRIVER'?{driverUserId:auth.userId}:{riderUserId:auth.userId},orderBy:[{createdAt:'desc'},{id:'desc'}],take:21,...(q.cursor?{cursor:{id:q.cursor},skip:1}:{}),select:{id:true,status:true,createdAt:true,quote:{select:{pickup:true,dropoff:true,totalMinor:true,currency:true}}}});
  return{trips:rows.slice(0,20).map(row=>({id:row.id,status:row.status,createdAt:row.createdAt,pickup:row.quote.pickup,dropoff:row.quote.dropoff,totalMinor:Number(row.quote.totalMinor),currency:row.quote.currency})),nextCursor:rows.length>20?rows[19]!.id:null};
 });
 app.get('/v1/drive/support',async request=>{
  const auth=await requireAuth(request),q=z.object({state:z.enum(['open','closed']).optional(),cursor:z.string().max(100).optional()}).strict().parse(request.query);
  if(q.cursor&&!await db.supportCase.findFirst({where:{id:q.cursor,userId:auth.userId,channel:'DRIVE'},select:{id:true}}))throw new AppError('NOT_FOUND','Case cursor not found.',404);
  const rows=await db.supportCase.findMany({where:{userId:auth.userId,channel:'DRIVE',...(q.state?{status:q.state==='closed'?{in:[...closed]}:{notIn:[...closed]}}:{})},select:{id:true,subject:true,status:true,createdAt:true,lastActivityAt:true,driveRideId:true},orderBy:[{createdAt:'desc'},{id:'desc'}],take:31,...(q.cursor?{cursor:{id:q.cursor},skip:1}:{})});
  return{cases:rows.slice(0,30),nextCursor:rows.length>30?rows[29]!.id:null};
 });
 app.post('/v1/drive/support',async(request,reply)=>{
  const auth=await requireAuth(request),input=supportCreateSchema.parse(request.body);if(input.role==='DRIVER')requireDriveDriverScope(auth);
  const result=await mutate(auth.userId,'drive.support.create',keyFor(request),input,async tx=>{
   if(input.rideId&&!await tx.driveRide.findFirst({where:{id:input.rideId,...(input.role==='DRIVER'?{driverUserId:auth.userId}:{riderUserId:auth.userId})},select:{id:true}}))throw new AppError('NOT_FOUND','Trip not found in this account.',404);
   if(input.ledgerTransactionId&&!await tx.ledgerTransaction.findFirst({where:{id:input.ledgerTransactionId,entries:{some:{account:{wallet:{is:{userId:auth.userId}}}}}},select:{id:true}}))throw new AppError('NOT_FOUND','Wallet transaction not found.',404);
   const attachmentUrls=await evidence(tx,auth.userId,input.attachmentIds);
   const context={topic:input.topic,issue:input.issue,role:input.role,...(input.subissue?{subissue:input.subissue}:{}),...(input.articleId?{articleId:input.articleId}:{})};
   const row=await tx.supportCase.create({data:{userId:auth.userId,channel:'DRIVE',category:'DRIVE',region:env.REGION,currency:env.CURRENCY,subject:input.subject,description:input.description,driveRideId:input.rideId,ledgerTransactionId:input.ledgerTransactionId,priority:input.topic==='safety'?'URGENT':'NORMAL',context,messages:{create:{authorUserId:auth.userId,kind:'CUSTOMER',body:input.description,attachmentUrls}}},select:{id:true}});
   const category=input.rideId?supportIncidentCategory(input.topic,input.issue):null;
   if(input.rideId&&category){
    const incident=await tx.driveIncident.create({data:{rideId:input.rideId,reporterUserId:auth.userId,category,description:input.description},select:{id:true}});
    await tx.supportCase.update({where:{id:row.id},data:{context:{...context,driveIncidentId:incident.id}}});
    await tx.driveRideEvent.create({data:{rideId:input.rideId,type:'INCIDENT_REPORTED',payload:{actorId:auth.userId,incidentId:incident.id,supportCaseId:row.id,category}}});
   }
   return{id:row.id};
  });
  publishSupportLiveEvent(result.id,'CASE_UPDATED');return reply.code(201).send(await readCase(auth.userId,result.id));
 });
 app.get('/v1/drive/support/cases/:id',async request=>{const auth=await requireAuth(request),{id}=idSchema.parse(request.params);return readCase(auth.userId,id);});
 app.post('/v1/drive/support/cases/:id/messages',async(request,reply)=>{
  const auth=await requireAuth(request),{id}=idSchema.parse(request.params),input=supportMessageSchema.parse(request.body);
  await mutate(auth.userId,'drive.support.reply.'+id,keyFor(request),input,async tx=>{
   const row=await tx.supportCase.findFirst({where:{id,userId:auth.userId,channel:'DRIVE'},select:{id:true,status:true,channel:true,userId:true,driveRideId:true,context:true}});if(!row)throw new AppError('NOT_FOUND','Drive support case not found.',404);if(row.status==='CLOSED')throw new AppError('CONFLICT','This case is closed. Start a new report if you need more help.',409);
   await tx.supportMessage.create({data:{caseId:id,authorUserId:auth.userId,kind:'CUSTOMER',body:input.body,attachmentUrls:await evidence(tx,auth.userId,input.attachmentIds)}});
   await tx.supportCase.update({where:{id},data:{status:row.status==='RESOLVED'?'OPEN':'WAITING_STAFF',resolvedAt:null,closedAt:null,lastActivityAt:new Date()}});if(row.status==='RESOLVED'){await beginDriveResponseCycle(tx,row,auth.userId);await syncLinkedDriveIncident(tx,row,auth.userId,false);}return{id};
  });publishSupportLiveEvent(id,'MESSAGE_ADDED');return reply.code(201).send(await readCase(auth.userId,id));
 });
 // Upload through the authenticated API: phone clients do not need a public
 // storage endpoint, exposed storage credentials, or a new native file module.
 app.post('/v1/drive/support/attachments',{bodyLimit:6*1024*1024},async(request,reply)=>{
  const auth=await requireAuth(request),input=supportUploadSchema.parse(request.body);storageReady();const bytes=Buffer.from(input.data,'base64');if(bytes.length>SUPPORT_IMAGE_LIMIT||!imageSignature(bytes,input.contentType))throw new AppError('BAD_REQUEST','Choose a valid JPEG, PNG or WebP image up to 4 MB.',400);
  const checksum=createHash('sha256').update(bytes).digest('hex'),objectKey=`drive-support/${auth.userId}/${input.uploadId}`;
  const asset=await db.mediaAsset.upsert({where:{objectKey},create:{ownerUserId:auth.userId,bucket:env.MINIO_BUCKET,objectKey,mediaType:'IMAGE',contentType:input.contentType,byteSize:BigInt(bytes.length),checksumSha256:checksum,visibility:'PRIVATE',variants:{name:input.name}},update:{}});
  if(asset.ownerUserId!==auth.userId||asset.checksumSha256!==checksum||asset.contentType!==input.contentType)throw new AppError('IDEMPOTENCY_CONFLICT','This upload key belongs to another photo.',409);
  if(asset.status!=='READY'){await objectRequest('PUT',objectKey,bytes,input.contentType);await db.mediaAsset.update({where:{id:asset.id},data:{status:'READY'}});}
  return reply.code(201).send({attachment:{id:asset.id,name:input.name,contentType:asset.contentType,byteSize:Number(asset.byteSize)}});
 });
 app.get('/v1/drive/support/attachments/:id',async request=>{
  const auth=await requireAuth(request),{id}=idSchema.parse(request.params);
  const asset=await db.mediaAsset.findFirst({where:{id,status:'READY',visibility:'PRIVATE',objectKey:{startsWith:'drive-support/'}}});if(!asset)throw new AppError('NOT_FOUND','Evidence image not found.',404);
  if(asset.ownerUserId!==auth.userId){await requirePermission(request,'support.manage');if(!await db.supportCase.findFirst({where:{channel:'DRIVE',messages:{some:{attachmentUrls:{array_contains:[attachmentPath(id)]}}}},select:{id:true}}))throw new AppError('NOT_FOUND','Evidence is not attached to a Drive case.',404);}
  if(Number(asset.byteSize)>SUPPORT_IMAGE_LIMIT)throw new AppError('BAD_REQUEST','Evidence image is too large.',400);
  const response=await objectRequest('GET',asset.objectKey),buffer=Buffer.from(await response.arrayBuffer());if(buffer.length!==Number(asset.byteSize)||!imageSignature(buffer,asset.contentType))throw new AppError('PROVIDER_UNAVAILABLE','Evidence image could not be verified.',503);
  return{attachment:{id:asset.id,contentType:asset.contentType,name:typeof(asset.variants as any)?.name==='string'?(asset.variants as any).name:'Evidence image',data:buffer.toString('base64')}};
 });
}
