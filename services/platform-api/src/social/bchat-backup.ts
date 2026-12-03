/** Bmail-owned ciphertext vault. Backup encryption keys stay on the user's devices. */
import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {resolve} from 'node:path';
import {requireSocialAuth} from './common.js';
import {requireRecentPasskey} from '../identity/passkey-routes.js';
import {db,bad,doc,createDoc,changeDoc,changeState,state,info,meta} from './bchat-store.js';
import {ownedReadyAsset,readyAsset,mediaUrl} from './bchat-media.js';
import {readAutomationPolicy} from './bchat-automation.js';
import {preferencesSchema,contactSchema} from './bchat-schemas.js';
import {storageIsConfigured} from '../bcloud/object-store.js';
import {MAX_RECOVERY_BYTES,saveCloudRecovery,verifyCloudRecovery,openCloudRecovery,deleteCloudRecovery} from './bchat-cloud.js';
const base='/v1/bchat/v2/backup';
type Policy={enabled:boolean;frequency:'daily'|'weekly';includeMedia:boolean;nextRunAt:string|null;lastRunAt:string|null;lastStatus:'never'|'ok'|'failed'|'needs-device';lastError:string|null;keyId?:string;lastVerifiedAt?:string|null};
type Wrap={keyId:string;credentialId:string;salt:string;iv:string;ciphertext:string;method:'webauthn-prf'};
type Point={format:'bchat-bmail-encrypted-v2';bmail:string;keyId:string;assetId?:string;objectId?:string;storageProvider?:'bcloud';iv:string;sha256:string;bytes:number;exportHash:string;createdAt:string;trigger:'manual'|'scheduled';messageCount:number;mediaCount:number;mediaBytes:number};
const defaults=():Policy=>({enabled:false,frequency:'daily',includeMedia:false,nextRunAt:null,lastRunAt:null,lastStatus:'never',lastError:null,lastVerifiedAt:null});
const pid=(u:string)=>'backup-policy:'+u;
const period=(f:Policy['frequency'])=>(f==='daily'?1:7)*86400_000;
const policy=async(u:string)=>({...defaults(),...await doc<Policy>(pid(u))});
const write=(u:string,fn:(p:Policy)=>Policy)=>changeDoc<Policy>(pid(u),'BACKUP_POLICY',u,defaults,fn,u);
const b64=z.string().regex(/^[A-Za-z0-9_-]+$/);
export async function bmailIdentity(userId:string){
 const r=await db.userEmail.findFirst({where:{userId,verifiedAt:{not:null},normalized:{endsWith:'@bmail.com',mode:'insensitive'}},orderBy:[{isPrimary:'desc'},{createdAt:'asc'}],select:{normalized:true}});
 return r&&/^[a-z0-9.!#$%&'*+\/=?^_`{|}~-]+@bmail\.com$/i.test(r.normalized)?r.normalized.toLowerCase():null;
}
async function linked(u:string){const b=await bmailIdentity(u);if(!b)throw bad('Link and verify an @bmail.com address in BazID before using cloud recovery',409);return b;}
async function contract(u:string){
 const [bmail,p,points,wraps,legacy]=await Promise.all([bmailIdentity(u),policy(u),db.bChatRecord.findMany({where:{kind:'BCHAT_ENCRYPTED_BACKUP',ownerUserId:u},orderBy:{createdAt:'desc'},take:7}),db.bChatRecord.findMany({where:{kind:'BCHAT_KEY_WRAP',ownerUserId:u},take:10}),db.bChatRecord.count({where:{kind:'BACKUP_SNAPSHOT',ownerUserId:u}})]);
 return {storageProvider:'bcloud',storageConfigured:storageIsConfigured(),maxBackupBytes:MAX_RECOVERY_BYTES,bmail,...p,scheduler:'signed-in-device',healthChecks:'server',encrypted:true,keyWraps:wraps.map(r=>r.data as unknown as Wrap),history:points.map(r=>({id:r.id,...r.data as unknown as Point,recoveryIdentity:(r.data as unknown as Point).bmail,scope:['settings','contacts','profile','chat history',...(Number((r.data as unknown as Point).mediaCount)?['included media']:[])]})),legacyReadableSnapshots:legacy,scope:['settings','contacts','profile','accessible chat history'],mediaBudgetBytes:32*1024**2};
}
export async function processBChatBackupSchedules(limit=25){
 const rows=await db.bChatRecord.findMany({where:{kind:'BACKUP_POLICY'},orderBy:{updatedAt:'asc'},take:Math.min(100,Math.max(1,limit))});let processed=0;
 for(const row of rows){const p={...defaults(),...row.data as unknown as Policy};let verified=false;
  const bmail=await bmailIdentity(row.ownerUserId);const points=await db.bChatRecord.findMany({where:{kind:'BCHAT_ENCRYPTED_BACKUP',ownerUserId:row.ownerUserId},orderBy:{createdAt:'desc'},take:1});const point=points[0]?.data as unknown as Point|undefined;
  let error:string|null=!bmail?'The verified Bmail recovery address is no longer linked':null;
  if(point&&(await readAutomationPolicy(row.ownerUserId)).backupHealth&&(!p.lastVerifiedAt||Date.now()-Date.parse(p.lastVerifiedAt)>86400_000)){
   try{if(point.objectId){await verifyCloudRecovery(row.ownerUserId,point.objectId,point.bytes,point.sha256);verified=true;}else{if(!point.assetId)throw Error();const asset=await readyAsset(point.assetId);if(asset.ownerUserId!==row.ownerUserId)throw Error();const hash=createHash('sha256');for await(const chunk of createReadStream(resolve(process.env.BCHAT_UPLOAD_DIR??'data/bchat-uploads',point.assetId)))hash.update(chunk as Buffer);if(hash.digest('hex')!==point.sha256)throw Error();verified=true;}}
   catch{error='The latest encrypted recovery point failed its integrity check. Back up again on a trusted device.';}
  }
  const due=p.enabled&&p.nextRunAt&&Date.parse(p.nextRunAt)<=Date.now();await write(row.ownerUserId,c=>({...c,...verified&&!error?{lastVerifiedAt:new Date().toISOString()}:{},...error?{lastStatus:'failed',lastError:error}:due?{lastStatus:'needs-device',lastError:null}:{}}));processed++;
 }return {processed};
}
export function startBChatBackupWorker(input:{intervalMs?:number;log?:{error:(...args:any[])=>void}}={}){
 let active=false;const tick=async()=>{if(active)return;active=true;try{await processBChatBackupSchedules();}catch(e){input.log?.error({err:e},'BChat backup health check failed');}finally{active=false;}};const t=setInterval(()=>void tick(),Math.max(60_000,input.intervalMs??300_000));t.unref?.();void tick();return()=>clearInterval(t);
}
export async function bchatBackupRoutes(app:FastifyInstance){
 app.get(base,async req=>contract((await requireSocialAuth(req)).userId));
 app.patch(base,async req=>{const a=await requireSocialAuth(req);const p=z.object({enabled:z.boolean().optional(),frequency:z.enum(['daily','weekly']).optional(),includeMedia:z.boolean().optional(),keyId:z.string().uuid().optional()}).strict().parse(req.body);
  if(p.enabled===true){await requireRecentPasskey(req);await linked(a.userId);const keyId=p.keyId??(await policy(a.userId)).keyId;const wrap=await db.bChatRecord.findFirst({where:{kind:'BCHAT_KEY_WRAP',ownerUserId:a.userId,data:{path:['keyId'],equals:keyId??''}}});if(!wrap)throw bad('Prepare a passkey-encrypted recovery key on this device first',409);}
  await write(a.userId,c=>{const n={...c,...p};if(n.enabled&&(!c.enabled||p.frequency&&p.frequency!==c.frequency||!c.nextRunAt))n.nextRunAt=new Date().toISOString();if(!n.enabled)n.nextRunAt=null;return n;});return contract(a.userId);
 });
 app.post(base+'/keys',async req=>{
  const a=await requireRecentPasskey(req);await linked(a.userId);const p=z.object({keyId:z.string().uuid(),credentialId:z.string().min(10).max(2000),salt:b64.length(43),iv:b64.length(16),ciphertext:b64.min(60).max(100),method:z.literal('webauthn-prf')}).strict().parse(req.body);
  const proof=await doc<{credentialId:string}>('bazid-proof:'+a.sessionId);if(proof?.credentialId!==p.credentialId)throw bad('Verify the passkey that wraps this recovery key',403);
  const identity='bchat-key:'+a.userId+':'+createHash('sha256').update(p.keyId+p.credentialId).digest('hex');const old=await doc<Wrap>(identity);if(old&&JSON.stringify(old)!==JSON.stringify(p))throw bad('A recovery key wrap is immutable. Add another passkey instead.',409);if(!old)await createDoc('BCHAT_KEY_WRAP',a.userId,p,a.userId,[],undefined,identity);return {stored:true};
 });
 app.get(base+'/export',{config:{rateLimit:{max:6,timeWindow:'1 hour'}}},async req=>{
  const {userId}=await requireSocialAuth(req);const bmail=await linked(userId);if(!storageIsConfigured())throw bad('BCloud storage is not connected. Ask the administrator to configure it.',503);const [s,profile,memberships]=await Promise.all([state(userId),doc('profile:'+userId),db.chatParticipant.findMany({where:{userId},take:1000})]);
  if(memberships.length===1000)throw bad('This account needs the large-history backup service',413);
  const rows:unknown[]=[],assets=new Map<string,{id:string;name:string;bytes:number;url:string;contentType:string}>();
  for(const member of memberships){const g=await info(member.conversationId);if(g?.advancedPrivacy)continue;const pref=s.chats[member.conversationId]??{};const messages=await db.chatMessage.findMany({where:{conversationId:member.conversationId,deletedAt:null,...g&&g.type!=='direct'?{createdAt:{gte:member.joinedAt}}:{}},orderBy:[{createdAt:'asc'},{id:'asc'}],take:20001});
   if(rows.length+messages.length>20000)throw bad('This history exceeds the 20,000-message browser backup limit. Use the large-history service.',413);
   for(const m of messages){const md=await meta(m.id)??{};if(md.viewOnce||md.expiresAt&&Date.parse(md.expiresAt)<=Date.now()||pref.hiddenMessages?.includes(m.id)||pref.clearedBefore&&m.createdAt.toISOString()<=pref.clearedBefore)continue;
    rows.push({...m,attachmentBytes:m.attachmentBytes?.toString()??null,meta:md});
    if(m.assetId&&!assets.has(m.assetId)){try{const asset=await readyAsset(m.assetId);assets.set(asset.id,{id:asset.id,name:m.attachmentName??'File',bytes:Number(asset.byteSize),contentType:asset.contentType,url:mediaUrl(asset)});}catch{}}
   }
  }
  const source=JSON.stringify({format:'bchat-recovery-export-v2',accountId:userId,bmail,createdAt:new Date().toISOString(),state:s,profile,messages:rows,conversations:memberships.map(m=>({id:m.conversationId,joinedAt:m.joinedAt}))});if(Buffer.byteLength(source)>20*1024**2)throw bad('This history exceeds the browser backup memory limit',413);
  const exportId='bchat-export:'+crypto.randomUUID();await createDoc('BCHAT_BACKUP_EXPORT',userId,{hash:createHash('sha256').update(source).digest('hex'),messageCount:rows.length,bmail},userId,[],new Date(Date.now()+3600_000),exportId);return {exportId,source,assets:[...assets.values()],messageCount:rows.length};
 });
 app.post(base+'/points',async(req,reply)=>{
  const {userId}=await requireSocialAuth(req);const bmail=await linked(userId);const p=z.object({exportId:z.string().max(100),keyId:z.string().uuid(),assetId:z.string().regex(/^bcfile_[a-f0-9-]{36}$/),iv:b64.length(16),trigger:z.enum(['manual','scheduled']),mediaCount:z.number().int().min(0).max(20000),mediaBytes:z.number().int().min(0).max(32*1024**2)}).strict().parse(req.body);
  const pointId='bcbackup_'+createHash('sha256').update(p.exportId).digest('hex');
  const completed=await db.bChatRecord.findFirst({where:{id:pointId,kind:'BCHAT_ENCRYPTED_BACKUP',ownerUserId:userId}});
  if(completed){const saved=completed.data as unknown as Point;if(saved.keyId!==p.keyId||saved.iv!==p.iv)throw bad('This export was already saved with a different encryption key',409);return contract(userId);}
  const ex=await db.bChatRecord.findFirst({where:{id:p.exportId,kind:'BCHAT_BACKUP_EXPORT',ownerUserId:userId,expiresAt:{gt:new Date()}}});if(!ex)throw bad('Recovery export expired. Start the backup again.',409);const proof=ex.data as {hash:string;messageCount:number;bmail:string};if(proof.bmail!==bmail)throw bad('Recovery address changed. Start again.',409);
  if(!await db.bChatRecord.findFirst({where:{kind:'BCHAT_KEY_WRAP',ownerUserId:userId,data:{path:['keyId'],equals:p.keyId}}}))throw bad('Unknown recovery encryption key',403);
  const asset=await ownedReadyAsset(userId,p.assetId,['application/octet-stream']);if(Number(asset.byteSize)>MAX_RECOVERY_BYTES)throw bad('Recovery point exceeds the encrypted browser backup limit',413);const file=await doc<{sha256:string}>(asset.id);if(!file?.sha256)throw bad('Encrypted file is not committed',409);
  const objectId=await saveCloudRecovery({userId,exportId:p.exportId,assetId:asset.id,bytes:Number(asset.byteSize),sha256:file.sha256});const at=new Date().toISOString();const point:Point={format:'bchat-bmail-encrypted-v2',storageProvider:'bcloud',objectId,bmail,keyId:p.keyId,iv:p.iv,sha256:file.sha256,bytes:Number(asset.byteSize),exportHash:proof.hash,createdAt:at,trigger:p.trigger,messageCount:proof.messageCount,mediaCount:p.mediaCount,mediaBytes:p.mediaBytes};
  await db.bChatRecord.upsert({where:{id:'bcbackup_'+createHash('sha256').update(p.exportId).digest('hex')},create:{id:'bcbackup_'+createHash('sha256').update(p.exportId).digest('hex'),kind:'BCHAT_ENCRYPTED_BACKUP',ownerUserId:userId,scopeId:userId,data:point},update:{}});await write(userId,c=>({...c,keyId:p.keyId,lastRunAt:at,lastStatus:'ok',lastError:null,lastVerifiedAt:at,nextRunAt:c.enabled?new Date(Date.now()+period(c.frequency)).toISOString():null}));
  const old=await db.bChatRecord.findMany({where:{kind:'BCHAT_ENCRYPTED_BACKUP',ownerUserId:userId},orderBy:{createdAt:'desc'},skip:7,select:{id:true,data:true}});
  for(const row of old){try{const previous=row.data as unknown as Point;if(previous.objectId)await deleteCloudRecovery(userId,previous.objectId);await db.bChatRecord.deleteMany({where:{id:row.id,ownerUserId:userId}});}catch{req.log.warn({pointId:row.id},'BChat cloud retention will retry on the next backup');}}
  await db.bChatRecord.deleteMany({where:{id:p.exportId,ownerUserId:userId}});return reply.code(201).send(await contract(userId));
 });
 app.post(base+'/run',async()=>{throw bad('Backups must be encrypted on a trusted device. Use Back up now in BChat.',409);});
 app.get(base+'/history',async req=>({history:(await contract((await requireSocialAuth(req)).userId)).history}));
 app.get(base+'/history/:backupId/content',async(req,reply)=>{
  const {userId}=await requireSocialAuth(req);const {backupId}=z.object({backupId:z.string().max(100)}).parse(req.params);
  const row=await db.bChatRecord.findFirst({where:{id:backupId,kind:'BCHAT_ENCRYPTED_BACKUP',ownerUserId:userId}});
  if(!row)throw bad('Recovery point not found',404);const point=row.data as unknown as Point;
  if(point.bmail!==await linked(userId))throw bad('This point belongs to a different BMail recovery identity',403);
  if(!point.objectId)throw bad('This recovery point uses the earlier file download route',409);
  const file=await openCloudRecovery(userId,point.objectId);
  return reply.header('content-type','application/octet-stream').header('content-length',String(file.bytes)).header('cache-control','private, no-store').header('x-content-type-options','nosniff').send(file.body);
 });
 app.get(base+'/history/:backupId',async req=>{const {userId}=await requireSocialAuth(req);const {backupId}=z.object({backupId:z.string().max(100)}).parse(req.params);const row=await db.bChatRecord.findFirst({where:{id:backupId,kind:'BCHAT_ENCRYPTED_BACKUP',ownerUserId:userId}});if(!row)throw bad('Recovery point not found',404);const p=row.data as unknown as Point;if(p.bmail!==await linked(userId))throw bad('This point belongs to a different Bmail recovery identity',403);return {point:{id:row.id,...p,url:p.objectId?base+'/history/'+encodeURIComponent(row.id)+'/content':p.assetId?mediaUrl(await ownedReadyAsset(userId,p.assetId)):null}};});
 app.post(base+'/history/:backupId/restore',{bodyLimit:24*1024**2},async req=>{
  const {userId}=await requireRecentPasskey(req);const {backupId}=z.object({backupId:z.string().max(100)}).parse(req.params);const {source}=z.object({source:z.string().max(20*1024**2)}).strict().parse(req.body);const row=await db.bChatRecord.findFirst({where:{id:backupId,kind:'BCHAT_ENCRYPTED_BACKUP',ownerUserId:userId}});if(!row)throw bad('Recovery point not found',404);const point=row.data as unknown as Point;
  if(point.bmail!==await linked(userId)||createHash('sha256').update(source).digest('hex')!==point.exportHash)throw bad('Recovery data does not match the authenticated export',403);
  let payload:any;try{payload=JSON.parse(source);}catch{throw bad('Invalid recovery data');}if(payload.accountId!==userId||payload.format!=='bchat-recovery-export-v2')throw bad('This recovery point belongs to another account',403);
  const prefs=preferencesSchema.parse(payload.state?.prefs);if(prefs.strict)Object.assign(prefs,{lastSeen:'contacts',photo:'contacts',about:'contacts',groups:'contacts',silenceUnknown:true,protectIP:true,disableLinkPreviews:true});const contacts=z.array(contactSchema).max(2000).parse(payload.state?.contacts);
  await changeState(userId,s=>({...s,prefs:{...s.prefs,...prefs},contacts:contacts.map(c=>({...c,id:c.id??crypto.randomUUID()})),chats:{...s.chats,...payload.state.chats}}));if(payload.profile)await changeDoc('profile:'+userId,'PROFILE',userId,()=>({}),()=>payload.profile,userId);
  return {restored:true,backupId,restoredAt:new Date().toISOString(),messageHistory:'synced-from-current-server',archiveMessageCount:point.messageCount};
 });
 app.delete(base+'/history/:backupId',async req=>{const {userId}=await requireRecentPasskey(req);const {backupId}=z.object({backupId:z.string().max(100)}).parse(req.params);const row=await db.bChatRecord.findFirst({where:{id:backupId,ownerUserId:userId,kind:{in:['BCHAT_ENCRYPTED_BACKUP','BACKUP_SNAPSHOT']}}});if(!row)throw bad('Recovery point not found',404);const point=row.data as unknown as Point;if(point.objectId)await deleteCloudRecovery(userId,point.objectId);await db.bChatRecord.deleteMany({where:{id:backupId,ownerUserId:userId}});return {deleted:true};});
 app.delete(base+'/legacy',async req=>{const {userId}=await requireRecentPasskey(req);z.object({confirmation:z.literal('DELETE LEGACY BACKUPS')}).strict().parse(req.body);return {removed:(await db.bChatRecord.deleteMany({where:{kind:'BACKUP_SNAPSHOT',ownerUserId:userId}})).count};});
}
