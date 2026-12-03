import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {db,bad,info,meta,doc,createDoc,changeDoc,changeMeta,membership,messageAccess} from './bchat-store.js';
import {requireSocialAuth} from './common.js';
import {queueNotificationTx} from '../notifications/service.js';
import {publishBChatChange} from './bchat-sync.js';
import {ownedReadyAsset,mediaUrl} from './bchat-media.js';
import type {Poll,GroupInfo} from '../../../../packages/bchat-core/src/index.js';
export function publicPoll(p:Poll,userId:string):Poll{
 const votes=Object.values(p.votes);return {...p,counts:Object.fromEntries(p.options.map(o=>[o.id,votes.filter(v=>v.includes(o.id)).length])),totalVoters:votes.filter(v=>v.length).length,myVotes:p.votes[userId]??[],votes:p.anonymous?{[userId]:p.votes[userId]??[]}:p.votes};
}
export async function scheduleEventReminders(conversationId:string,messageId:string,start:string,minutes:number[],userIds:string[]){
 for(const userId of userIds)for(const minute of minutes){const due=new Date(Date.parse(start)-minute*60_000);if(due.getTime()<Date.now())continue;const id='bcremind:'+messageId+':'+userId+':'+minute;
  await db.bChatRecord.upsert({where:{id},create:{id,kind:'BCHAT_EVENT_REMINDER',ownerUserId:userId,scopeId:conversationId,data:{messageId,minute,status:'pending'},expiresAt:due},update:{}});
 }
}
export async function processBChatReminders(){
 const rows=await db.bChatRecord.findMany({where:{kind:'BCHAT_EVENT_REMINDER',expiresAt:{lte:new Date()},data:{path:['status'],equals:'pending'}},orderBy:{expiresAt:'asc'},take:100});let sent=0;
 for(const row of rows){const data=row.data as {messageId:string;minute:number;status:string};const md=await meta(data.messageId);const message=await db.chatMessage.findUnique({where:{id:data.messageId},select:{deletedAt:true}});const member=await db.chatParticipant.findFirst({where:{conversationId:row.scopeId!,userId:row.ownerUserId}});
  const valid=member&&message&&!message.deletedAt&&md?.event&&md.event.responses[row.ownerUserId]!=='no'&&Date.parse(md.event.start)>Date.now()&&(!md.expiresAt||Date.parse(md.expiresAt)>Date.now());
  const result=await db.$transaction(async tx=>{const claimed=await tx.bChatRecord.updateMany({where:{id:row.id,version:row.version},data:{data:{...data,status:valid?'sent':'cancelled'},version:{increment:1}}});if(!claimed.count||!valid)return false;
   await queueNotificationTx(tx,{userId:row.ownerUserId,category:'BAZCHAT',title:'BChat event reminder',body:md!.event!.title+' starts in '+data.minute+' minutes',resourceType:'ChatConversation',resourceId:row.scopeId!,channels:['PUSH']});return true;});
  if(result){sent++;await publishBChatChange([row.ownerUserId],'reminder',row.scopeId!);}
 }return {sent};
}
export async function bchatInteractiveRoutes(app:FastifyInstance){
 const cp=z.object({conversationId:z.string().min(5).max(100)}),mp=cp.extend({messageId:z.string().min(5).max(100)}),base='/v1/bchat/v2';
 let running=false;const tick=async()=>{if(running)return;running=true;try{await processBChatReminders();}catch(e){app.log.error({err:e},'BChat reminder job failed');}finally{running=false;}};let timer:ReturnType<typeof setInterval>|undefined;app.addHook('onReady',async()=>{if(process.env.NODE_ENV==='test')return;timer=setInterval(()=>void tick(),30_000);timer.unref?.();});app.addHook('onClose',async()=>{if(timer)clearInterval(timer);});
 app.patch(base+'/conversations/:conversationId/messages/:messageId/poll',async req=>{const {userId}=await requireSocialAuth(req);const {conversationId,messageId}=mp.parse(req.params);const p=z.object({question:z.string().trim().min(1).max(300)}).strict().parse(req.body);const {message,data}=await messageAccess(conversationId,messageId,userId);
  if(message.senderUserId!==userId||message.deletedAt||!data.poll||Date.now()-message.createdAt.getTime()>900_000)throw bad('Only the author can edit a poll question in its first 15 minutes',403);
  const result=await changeMeta(messageId,userId,m=>({...m,poll:{...m.poll!,question:p.question,editedAt:new Date().toISOString()}}),conversationId);return {poll:publicPoll(result.poll!,userId)};
 });
 app.get(base+'/conversations/:conversationId/messages/:messageId/reminders',async req=>{const {userId}=await requireSocialAuth(req);const {conversationId,messageId}=mp.parse(req.params);await messageAccess(conversationId,messageId,userId);const rows=await db.bChatRecord.findMany({where:{kind:'BCHAT_EVENT_REMINDER',ownerUserId:userId,scopeId:conversationId,data:{path:['messageId'],equals:messageId}},select:{data:true}});return {minutes:rows.map(r=>(r.data as {minute:number}).minute)};});
 app.post(base+'/conversations/:conversationId/messages/:messageId/reminders',async req=>{const {userId}=await requireSocialAuth(req);const {conversationId,messageId}=mp.parse(req.params);const p=z.object({minutes:z.array(z.number().int().min(1).max(10080)).max(3)}).strict().parse(req.body);const {data}=await messageAccess(conversationId,messageId,userId);if(!data.event)throw bad('Event unavailable',404);if(p.minutes.some(minute=>Date.parse(data.event!.start)-minute*60_000<=Date.now()))throw bad('Choose a reminder time that is still in the future');
  await db.bChatRecord.deleteMany({where:{kind:'BCHAT_EVENT_REMINDER',ownerUserId:userId,scopeId:conversationId,data:{path:['messageId'],equals:messageId}}});await scheduleEventReminders(conversationId,messageId,data.event.start,[...new Set(p.minutes)],[userId]);return {saved:true};
 });
 app.patch(base+'/groups/:conversationId/tag',async req=>{const {userId}=await requireSocialAuth(req);const {conversationId}=cp.parse(req.params);await membership(conversationId,userId);const g=await info(conversationId);if(!g||g.type==='direct')throw bad('Member tags belong to groups');const {tag}=z.object({tag:z.string().trim().max(40)}).strict().parse(req.body);
  const result=await changeDoc<GroupInfo>('group:'+conversationId,'GROUP',g.creatorId,()=>g,d=>({...d,memberTags:{...d.memberTags,[userId]:tag}}),conversationId);return {tag:result.memberTags?.[userId]};
 });
 app.patch(base+'/groups/:conversationId/avatar',async req=>{const {userId}=await requireSocialAuth(req);const {conversationId}=cp.parse(req.params);await membership(conversationId,userId);const g=await info(conversationId);if(!g||g.type==='direct'||g.editInfo==='admins'&&!g.admins.includes(userId))throw bad('You cannot edit this group picture',403);const {assetId}=z.object({assetId:z.string().max(100).nullable()}).strict().parse(req.body);
  if(assetId)await ownedReadyAsset(userId,assetId,['image/png','image/jpeg','image/webp','image/gif']);await changeDoc<GroupInfo>('group:'+conversationId,'GROUP',g.creatorId,()=>g,d=>({...d,avatarAssetId:assetId??undefined}),conversationId);return {updated:true};
 });
 app.get(base+'/stickers',async req=>{const {userId}=await requireSocialAuth(req);const rows=await db.bChatRecord.findMany({where:{kind:'BCHAT_STICKER_PACK',ownerUserId:userId},orderBy:{createdAt:'asc'},take:50});return {packs:await Promise.all(rows.map(async r=>{const p=r.data as {name:string;stickers:{assetId:string;label:string}[]};return {id:r.id,name:p.name,stickers:await Promise.all(p.stickers.map(async s=>{try{return {...s,url:mediaUrl(await ownedReadyAsset(userId,s.assetId))};}catch{return {...s,url:null};}}))};}))};});
 app.post(base+'/stickers',async(req,reply)=>{const {userId}=await requireSocialAuth(req);const p=z.object({name:z.string().trim().min(1).max(60),stickers:z.array(z.object({assetId:z.string().max(100),label:z.string().max(60)}).strict()).min(1).max(60)}).strict().parse(req.body);if(await db.bChatRecord.count({where:{kind:'BCHAT_STICKER_PACK',ownerUserId:userId}})>=50)throw bad('You can save 50 sticker packs');for(const s of p.stickers)await ownedReadyAsset(userId,s.assetId,['image/png','image/webp','image/gif']);const r=await createDoc('BCHAT_STICKER_PACK',userId,p,userId);return reply.code(201).send({pack:{id:r.id,...p}});});
 app.delete(base+'/stickers/:packId',async req=>{const {userId}=await requireSocialAuth(req);const {packId}=z.object({packId:z.string().max(100)}).parse(req.params);const r=await db.bChatRecord.deleteMany({where:{id:packId,kind:'BCHAT_STICKER_PACK',ownerUserId:userId}});if(!r.count)throw bad('Sticker pack not found',404);return {deleted:true};});
}
