/** Opt-in generic Web Push with a durable feed cursor and independently retryable deliveries. */
import type {FastifyInstance} from 'fastify';
import webpush from 'web-push';
import {z} from 'zod';
import {createHash} from 'node:crypto';
import {requireSocialAuth} from './common.js';
import {db,bad,json,state} from './bchat-store.js';
const base='/v1/bchat/v2/push';
const configured=()=>!!process.env.BCHAT_VAPID_PUBLIC_KEY&&!!process.env.BCHAT_VAPID_PRIVATE_KEY&&!!process.env.BCHAT_VAPID_SUBJECT;
export function allowedPushEndpoint(endpoint:string){try{const u=new URL(endpoint);return u.protocol==='https:'&&!u.username&&!u.password&&(!u.port||u.port==='443')&&(['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com'].includes(u.hostname)||u.hostname.endsWith('.notify.windows.com'));}catch{return false;}}
type Payload={title:string;body:string;tag:string;url:string};
type Job={status:'pending'|'sending'|'sent'|'failed'|'dead';attempts:number;next?:number;payload:Payload};
const cursorId='bchat-push:feed-cursor';
export async function enqueueBChatWebPush(){
 return db.$transaction(async tx=>{
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('bchat-web-push-feed'))`;
  const row=await tx.bChatRecord.findUnique({where:{id:cursorId}});
  const cursor=(row?.data??{at:new Date(Date.now()-86400_000).toISOString(),id:''}) as {at:string;id:string};
  const notifications=await tx.notification.findMany({where:{category:'BAZCHAT',OR:[{createdAt:{gt:new Date(cursor.at)}},{createdAt:new Date(cursor.at),id:{gt:cursor.id}}]},orderBy:[{createdAt:'asc'},{id:'asc'}],take:100});
  for(const n of notifications){
   if(n.createdAt.getTime()+86400_000<=Date.now())continue;
   const prefs=await tx.bChatRecord.findUnique({where:{id:'prefs:'+n.userId}});if(!(prefs?.data as any)?.prefs?.desktopNotifications)continue;
   const notificationPreference=await tx.notificationPreference.findUnique({where:{userId_category_channel:{userId:n.userId,category:'BAZCHAT',channel:'PUSH'}}});if(notificationPreference?.enabled===false)continue;
   const subs=await tx.bChatRecord.findMany({where:{kind:'BCHAT_WEB_PUSH',ownerUserId:n.userId,createdAt:{lte:n.createdAt}},take:20});
   for(const sub of subs){const id='bcpush:'+n.id+':'+sub.id,payload:Payload={title:'BChat',body:'You have a new BChat notification',tag:'bchat-'+(n.resourceId??n.id),url:'/#tab=chats'+(n.resourceType==='ChatConversation'&&n.resourceId?'&chat='+encodeURIComponent(n.resourceId):'')};await tx.bChatRecord.upsert({where:{id},create:{id,kind:'BCHAT_WEB_PUSH_JOB',ownerUserId:n.userId,scopeId:sub.id,data:json({status:'pending',attempts:0,payload}),expiresAt:new Date(n.createdAt.getTime()+86400_000)},update:{}});}
  }
  if(notifications.length){const n=notifications.at(-1)!;await tx.bChatRecord.upsert({where:{id:cursorId},create:{id:cursorId,kind:'BCHAT_WEB_PUSH_CURSOR',ownerUserId:'bchat-system',data:json({at:n.createdAt.toISOString(),id:n.id})},update:{data:json({at:n.createdAt.toISOString(),id:n.id}),version:{increment:1}}});}
  return notifications.length;
 },{timeout:45_000});
}
export async function processBChatWebPush(){
 if(!configured())return {sent:0};webpush.setVapidDetails(process.env.BCHAT_VAPID_SUBJECT!,process.env.BCHAT_VAPID_PUBLIC_KEY!,process.env.BCHAT_VAPID_PRIVATE_KEY!);await enqueueBChatWebPush();let sent=0;
 const jobs=await db.bChatRecord.findMany({where:{kind:'BCHAT_WEB_PUSH_JOB',expiresAt:{gt:new Date()},OR:[{data:{path:['status'],equals:'pending'}},{AND:[{data:{path:['status'],equals:'failed'}},{data:{path:['next'],lte:Date.now()}}]},{data:{path:['status'],equals:'sending'},updatedAt:{lt:new Date(Date.now()-60_000)}}]},orderBy:{createdAt:'asc'},take:100});
 for(const job of jobs){const d=job.data as unknown as Job;const sub=await db.bChatRecord.findFirst({where:{id:job.scopeId??'',kind:'BCHAT_WEB_PUSH',ownerUserId:job.ownerUserId}});if(!sub||!(await state(job.ownerUserId)).prefs.desktopNotifications||d.attempts>=5){await db.bChatRecord.updateMany({where:{id:job.id,version:job.version},data:{data:json({...d,status:'dead'}),version:{increment:1}}});continue;}
  const claim=await db.bChatRecord.updateMany({where:{id:job.id,version:job.version},data:{data:json({...d,status:'sending',attempts:d.attempts+1}),version:{increment:1}}});if(!claim.count)continue;
  try{await webpush.sendNotification(sub.data as any,JSON.stringify(d.payload),{TTL:Math.max(1,Math.min(3600,Math.floor((job.expiresAt!.getTime()-Date.now())/1000))),timeout:15_000,urgency:'normal'});await db.bChatRecord.updateMany({where:{id:job.id,version:job.version+1},data:{data:json({...d,status:'sent',attempts:d.attempts+1}),version:{increment:1}}});sent++;}
  catch(e){const status=Number((e as {statusCode?:number}).statusCode);if(status===404||status===410)await db.bChatRecord.deleteMany({where:{id:sub.id,ownerUserId:job.ownerUserId}});await db.bChatRecord.updateMany({where:{id:job.id,version:job.version+1},data:{data:json({...d,status:status===404||status===410||d.attempts>=4?'dead':'failed',attempts:d.attempts+1,next:Date.now()+Math.min(3600_000,30_000*2**d.attempts)}),version:{increment:1}}});}
 }
 await db.bChatRecord.deleteMany({where:{kind:'BCHAT_WEB_PUSH_JOB',expiresAt:{lt:new Date()}}});return {sent};
}
export async function bchatPushRoutes(app:FastifyInstance){
 let busy=false;let timer:ReturnType<typeof setInterval>|undefined;app.addHook('onReady',async()=>{if(process.env.NODE_ENV==='test')return;timer=setInterval(()=>{if(busy)return;busy=true;void processBChatWebPush().catch(e=>app.log.error({err:e},'BChat Web Push delivery failed')).finally(()=>{busy=false;});},15_000);timer.unref?.();});app.addHook('onClose',async()=>{if(timer)clearInterval(timer);});
 app.get(base,async req=>{const {userId}=await requireSocialAuth(req);const subs=await db.bChatRecord.findMany({where:{kind:'BCHAT_WEB_PUSH',ownerUserId:userId},select:{data:true},take:20});return {configured:configured(),publicKey:configured()?process.env.BCHAT_VAPID_PUBLIC_KEY:null,preview:'generic',subscriptions:subs.map(s=>(s.data as {endpoint:string}).endpoint)};});
 app.post(base+'/subscriptions',async req=>{const {userId}=await requireSocialAuth(req);if(!configured())throw bad('The administrator must configure Web Push VAPID keys first',503);const p=z.object({endpoint:z.string().max(2000),expirationTime:z.number().nullable().optional(),keys:z.object({p256dh:z.string().regex(/^[A-Za-z0-9_-]{87}$/),auth:z.string().regex(/^[A-Za-z0-9_-]{22}$/)}).strict()}).strict().parse(req.body);if(!allowedPushEndpoint(p.endpoint))throw bad('Unsupported browser push service');const id='bcsubscription:'+createHash('sha256').update(p.endpoint).digest('hex');const old=await db.bChatRecord.findUnique({where:{id}});if(old&&old.ownerUserId!==userId)throw bad('Disable this browser subscription on the previous account first',409);if(!old&&await db.bChatRecord.count({where:{kind:'BCHAT_WEB_PUSH',ownerUserId:userId}})>=20)throw bad('Remove an old browser subscription first');await db.bChatRecord.upsert({where:{id},create:{id,kind:'BCHAT_WEB_PUSH',ownerUserId:userId,data:json(p)},update:{data:json(p),version:{increment:1}}});return {id,subscribed:true};});
 app.delete(base+'/subscriptions',async req=>{const {userId}=await requireSocialAuth(req);const {endpoint}=z.object({endpoint:z.string().max(2000)}).strict().parse(req.body);const id='bcsubscription:'+createHash('sha256').update(endpoint).digest('hex');await db.bChatRecord.deleteMany({where:{id,kind:'BCHAT_WEB_PUSH',ownerUserId:userId}});return {removed:true};});
}
