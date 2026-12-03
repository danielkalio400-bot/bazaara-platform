import {receiptAllowed,visibleAbout,modernProfile} from './bchat-modern.js';
import {requireKnownBChatMember} from './bchat-store.js';
import {classifyUnknownMessage,messageRequest} from './bchat-safety.js';
import {publicPoll,scheduleEventReminders} from './bchat-interactive.js';
import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {Prisma} from '@bazaara/db';
import {requireSocialAuth,excludedUserIds} from './common.js';
import {ownedReadyAsset,readyAsset,mediaUrl,serializeAsset,makePrivate,viewOnceUrl} from './bchat-media.js';
import {queueNotification} from '../notifications/service.js';
import {directKey,cursorAfter} from './rules.js';
import {db,bad,json,doc,createDoc,changeDoc,state,changeState,info,meta,changeMeta,membership,groupAdmin,checkPair,messageAccess} from './bchat-store.js';
import {id,chatPrefsSchema,sendSchema,groupSchema} from './bchat-schemas.js';
import {DEFAULT_PREFS,recipientCanSee,type GroupInfo,type MessageMeta,type ChatPreferences,type Preferences} from '../../../../packages/bchat-core/src/index.js';

const cp=z.object({conversationId:id});const mp=cp.extend({messageId:id});
const pselect={id:true,displayName:true,socialProfile:{select:{handle:true}}} as const;
type Row=Prisma.ChatMessageGetPayload<{include:{replyTo:true}}>;
type ForwardRow=Prisma.ChatMessageGetPayload<object>;
type Projection={metas:Map<string,MessageMeta>;prefs:Map<string,Preferences>};
async function projection(rows:Row[],people:{userId:string}[]):Promise<Projection>{
 const ids=[...new Set(rows.flatMap(m=>[m.id,...m.replyTo?[m.replyTo.id]:[]]))];
 const users=[...new Set([...people.map(p=>p.userId),...rows.map(m=>m.senderUserId)])];
 const records=await db.bChatRecord.findMany({where:{id:{in:[...ids.map(id=>'message:'+id),...users.map(id=>'prefs:'+id)]}},select:{id:true,data:true}});
 return {metas:new Map(records.filter(r=>r.id.startsWith('message:')).map(r=>[r.id.slice(8),r.data as unknown as MessageMeta])),prefs:new Map(users.map(userId=>{const r=records.find(r=>r.id==='prefs:'+userId);return [userId,(r?.data as {prefs:Preferences}|undefined)?.prefs??DEFAULT_PREFS];}))};
}
export async function publicMessage(m:Row,userId:string,people?:{userId:string;lastReadAt:Date}[],cache?:Projection){
 const data=cache?cache.metas.get(m.id)??{}:await meta(m.id)??{};const expired=!!data.expiresAt&&Date.parse(data.expiresAt)<=Date.now();
 const hidden=!!m.deletedAt||expired;
 let attachment=null;
 const unopened=!!data.viewOnce&&m.senderUserId!==userId;
 if(m.assetId&&!hidden&&!unopened){try{const a=await readyAsset(m.assetId);attachment={...serializeAsset(a),name:m.attachmentName??'File',url:mediaUrl(a,300)};}catch{/* Retired assets are not returned. */}}
 const senderPrefs=cache?.prefs.get(m.senderUserId)??(people?(await state(m.senderUserId)).prefs:DEFAULT_PREFS);
 const receipts=people?await Promise.all(people.filter(p=>p.userId!==m.senderUserId).map(async p=>({userId:p.userId,readAt:(await receiptAllowed(p.userId,m.senderUserId,(cache?.prefs.get(p.userId)??(await state(p.userId)).prefs).readReceipts))&&(await receiptAllowed(m.senderUserId,p.userId,senderPrefs.readReceipts))&&p.lastReadAt>=m.createdAt?p.lastReadAt:null}))):undefined;
 const quoteMeta=m.replyTo?(cache?cache.metas.get(m.replyTo.id):await meta(m.replyTo.id)):null;
 const quoteHidden=!!m.replyTo?.deletedAt||!!quoteMeta?.viewOnce||!!quoteMeta?.expiresAt&&Date.parse(quoteMeta.expiresAt)<=Date.now();
 return {id:m.id,conversationId:m.conversationId,senderUserId:m.senderUserId,body:hidden?null:m.body,createdAt:m.createdAt,
  deletedAt:m.deletedAt??(expired?data.expiresAt:null),attachment,attachmentName:hidden?null:m.attachmentName,attachmentType:hidden?null:m.attachmentType,attachmentBytes:hidden?null:Number(m.attachmentBytes??0),replyToMessageId:m.replyToMessageId,
  replyTo:m.replyTo?{id:m.replyTo.id,senderUserId:m.replyTo.senderUserId,body:quoteHidden?null:m.replyTo.body,deletedAt:m.replyTo.deletedAt??(quoteHidden?quoteMeta?.expiresAt??m.replyTo.createdAt:null)}:null,
  meta:hidden?{expiresAt:data.expiresAt}:{...data,...data.poll?{poll:publicPoll(data.poll,userId)}:{}},receipts};
}
async function members(conversationId:string){return db.chatParticipant.findMany({where:{conversationId},include:{user:{select:pselect}}});}
async function canSend(conversationId:string,userId:string){
 await membership(conversationId,userId);const g=await info(conversationId);const people=await members(conversationId);
 if(g&&g.type!=='direct'&&g.sendMessages==='admins'&&!g.admins.includes(userId))throw bad('Only admins can send messages in this group',403);
 if(!g||g.type==='direct'){const peer=people.find(p=>p.userId!==userId);if(!peer)throw bad('Recipient unavailable',409);await checkPair(userId,peer.userId);}
 return {g,people};
}
export async function send(conversationId:string,userId:string,input:z.infer<typeof sendSchema>,forward?:ForwardRow){
 const {g,people}=await canSend(conversationId,userId);
 const previous=await db.chatMessage.findUnique({where:{senderUserId_clientNonce:{senderUserId:userId,clientNonce:input.clientNonce}},include:{replyTo:true}});if(previous){if(previous.conversationId!==conversationId)throw bad('Message identifier was already used',409);return {message:await publicMessage(previous,userId),inserted:false};}
 if(input.replyToMessageId){const r=await messageAccess(conversationId,input.replyToMessageId,userId);if(r.message.deletedAt)throw bad('Reply target was deleted');}
 let asset:Awaited<ReturnType<typeof readyAsset>>|null=null;
 if(input.assetId){asset=forward&&forward.assetId===input.assetId?await readyAsset(input.assetId):await ownedReadyAsset(userId,input.assetId);
  if(Number(asset.byteSize)>2*1024**3)throw bad('Attachments are limited to 2 GB');
  if(input.viewOnce&&!/^(image|video|audio)\//.test(asset.contentType))throw bad('View once supports photos, videos and voice messages');
  if(!g||g.type==='direct')for(const p of people.filter(p=>p.userId!==userId)){const s=await state(p.userId);if(s.prefs.strict&&!s.contacts.some(c=>c.userId===userId))throw bad('This contact accepts attachments only from saved contacts',403);}
  await makePrivate(asset);
 }
 const mentionAll=!!g&&g.type!=='direct'&&(input.mentionAll===true||/(^|\s)@all\b/.test(input.body));
 if(mentionAll&&people.length>32&&!g!.admins.includes(userId))throw bad('Only admins can mention everyone in groups larger than 32 members',403);
 const mentions=[...new Set([...(input.mentions??[]),...people.filter(p=>p.user.socialProfile?.handle&&input.body.includes('@'+p.user.socialProfile.handle)).map(p=>p.userId)])];
 if(mentions.some(id=>!people.some(p=>p.userId===id)))throw bad('Mentions must refer to members of this conversation');
 if(input.poll?.endsAt&&(Date.parse(input.poll.endsAt)<=Date.now()||Date.parse(input.poll.endsAt)>Date.now()+365*86400_000))throw bad('Poll closing time must be in the next year');
 const own=await state(userId);const timer=g?.disappearing??own.prefs.defaultTimer;
 const data:MessageMeta={...mentions.length?{mentions}:{},...mentionAll?{mentionAll:true}:{},...forward?{forwarded:true}: {},...input.viewOnce?{viewOnce:true,openedBy:[]}:{},...input.voice?{voice:true}:{},...input.videoNote?{videoNote:true}:{},...input.sticker?{sticker:true}:{},
  ...timer?{expiresAt:new Date(Date.now()+timer*1000).toISOString()}:{},
  ...input.poll?{poll:{question:input.poll.question,options:input.poll.options.map(label=>({id:crypto.randomUUID(),label})),multiple:input.poll.multiple,anonymous:input.poll.anonymous,endsAt:input.poll.endsAt,votes:{}}}:{},
  ...input.event?{event:{...input.event,responses:{}}}:{},
  ...input.contact?{contact:{...input.contact,id:input.contact.id??crypto.randomUUID()}}:{},
  ...input.location?{location:{latitude:input.location.latitude,longitude:input.location.longitude,label:input.location.label,...input.location.liveMinutes?{liveUntil:new Date(Date.now()+input.location.liveMinutes*60000).toISOString(),updatedAt:new Date().toISOString()}: {}}}:{},
 };
 let message:Row;let inserted=false;
 try{message=await db.$transaction(async tx=>{
  const m=await tx.chatMessage.create({data:{conversationId,senderUserId:userId,body:input.body,clientNonce:input.clientNonce,assetId:asset?.id,attachmentName:asset?(input.attachmentName??'File'):null,attachmentType:asset?.contentType,attachmentBytes:asset?.byteSize,replyToMessageId:input.replyToMessageId},include:{replyTo:true}});
  await tx.bChatRecord.create({data:{id:'message:'+m.id,kind:'MESSAGE',ownerUserId:userId,scopeId:conversationId,data:json(data),expiresAt:timer?new Date(Date.now()+timer*1000):null}});
  await tx.chatConversation.update({where:{id:conversationId},data:{updatedAt:new Date()}});return m;});inserted=true;
 }catch(e){if(!(e instanceof Prisma.PrismaClientKnownRequestError&&e.code==='P2002'))throw e;
  const found=await db.chatMessage.findUnique({where:{senderUserId_clientNonce:{senderUserId:userId,clientNonce:input.clientNonce}},include:{replyTo:true}});
  if(!found||found.conversationId!==conversationId)throw bad('Message identifier was already used',409);message=found;
 }
 if(inserted){for(const p of people.filter(p=>p.userId!==userId)){
  const s=await state(p.userId);const held=(!g||g.type==='direct')?await classifyUnknownMessage(p.userId,userId,conversationId,input.body):false;if(held)continue;if(!s.prefs.keepArchived&&s.chats[conversationId]?.archived)await changeState(p.userId,s=>({...s,chats:{...s.chats,[conversationId]:{...s.chats[conversationId],archived:false}}}));
  const notificationMode=s.chats[conversationId]?.notify??(g&&g.type!=='direct'?s.prefs.groupNotifications:'all');
  const allMention=mentionAll&&s.chats[conversationId]?.mentionAll!==false;
  const highlighted=allMention||mentions.includes(p.userId)||s.contacts.some(c=>c.userId===userId);
  if((allMention||(s.chats[conversationId]?.muteUntil??0)<Date.now())&&(notificationMode==='all'||highlighted))await queueNotification({userId:p.userId,category:'BAZCHAT',title:g?.name??'New BChat message',body:s.prefs.notificationPreview?input.body.slice(0,120):'You have a new message',resourceType:'ChatConversation',resourceId:conversationId,channels:['PUSH']}).catch(()=>undefined);
 }}
 if(inserted&&input.event)await scheduleEventReminders(conversationId,message.id,input.event.start,input.event.reminderMinutes??[15],people.map(p=>p.userId));
 return {message:await publicMessage(message,userId),inserted};
}
export async function bchatMessagingRoutes(app:FastifyInstance){
 for(const base of ['/v1/bchat/v2']){
 app.get(base+'/conversations',async req=>{
  const {userId}=await requireSocialAuth(req);const s=await state(userId);const blockedIds=await excludedUserIds(userId);
  const rows=await db.chatParticipant.findMany({where:{userId},orderBy:{conversation:{updatedAt:'desc'}},take:300,include:{conversation:{include:{participants:{include:{user:{select:pselect}}}}}}});
  const conversations=await Promise.all(rows.map(async m=>{
   const g=await info(m.conversationId);const prefs=s.chats[m.conversationId]??{};
   const since=g&&g.type!=='direct'?m.joinedAt:undefined;
   const where={conversationId:m.conversationId,deletedAt:null,createdAt:{...since?{gte:since}:{},...prefs.clearedBefore?{gt:new Date(prefs.clearedBefore)}:{}}};
   const messages=await db.chatMessage.findMany({where,orderBy:[{createdAt:'desc'},{id:'desc'}],take:30,include:{replyTo:true}});
   let latestMessage=null;
   for(const x of messages){const md=await meta(x.id);if(!prefs.hiddenMessages?.includes(x.id)&&(!md?.expiresAt||Date.parse(md.expiresAt)>Date.now())){latestMessage={id:x.id,body:x.body||(md?.poll?'Poll: '+md.poll.question:md?.event?'Event: '+md.event.title:md?.contact?'Contact: '+md.contact.name:md?.location?'Location':md?.viewOnce?'View once media':md?.voice?'Voice message':md?.videoNote?'Video note':null),senderUserId:x.senderUserId,createdAt:x.createdAt,attachmentName:x.attachmentName,mentions:md?.mentions,mentionAll:md?.mentionAll};break;}}
   const participants=await Promise.all(m.conversation.participants.map(async p=>{
    const ps=await state(p.userId);const profile=await doc<{avatarAssetId?:string;about?:string}>('profile:'+p.userId);const pr=await db.bChatRecord.findUnique({where:{id:'presence:'+p.userId}});let avatar=null;
    if(!blockedIds.includes(p.userId)&&profile?.avatarAssetId&&recipientCanSee(ps.prefs.photo,p.userId,userId,ps.contacts)){try{avatar=mediaUrl(await readyAsset(profile.avatarAssetId),300);}catch{}}
    const available=!blockedIds.includes(p.userId);const seen=available&&recipientCanSee(ps.prefs.lastSeen,p.userId,userId,ps.contacts);
    return {...p.user,socialProfile:{handle:(await modernProfile(p.userId)).username},avatar,about:available&&recipientCanSee(ps.prefs.about,p.userId,userId,ps.contacts)?await visibleAbout(p.userId):undefined,
      online:available&&(ps.prefs.online==='everyone'||seen)&&!!pr?.expiresAt&&pr.expiresAt>new Date(),lastSeen:seen?pr?.updatedAt??null:null};
   }));
   const expired=await db.bChatRecord.findMany({where:{kind:'MESSAGE',scopeId:m.conversationId,expiresAt:{lte:new Date()}},select:{id:true}});
   const unread=await db.chatMessage.count({where:{...where,id:{notIn:[...expired.map(x=>x.id.slice(8)),...(prefs.hiddenMessages??[])]},createdAt:{...where.createdAt,gt:new Date(Math.max(m.lastReadAt.getTime(),prefs.clearedBefore?Date.parse(prefs.clearedBefore):0))},senderUserId:{not:userId}}});
   return {request:await messageRequest(userId,m.conversationId)??undefined,id:m.conversationId,createdAt:m.conversation.createdAt,updatedAt:m.conversation.updatedAt,participants,latestMessage,unread,info:g?{...g,avatar:g.avatarAssetId?await readyAsset(g.avatarAssetId).then(a=>mediaUrl(a)).catch(()=>null):null}:null,prefs,lastReadAt:m.lastReadAt};
  }));return {conversations};
 });
 app.post(base+'/conversations',{config:{rateLimit:{max:20,timeWindow:'1 minute'}}},async(req,reply)=>{
  const {userId}=await requireSocialAuth(req);const {recipientUserId}=z.object({recipientUserId:id}).strict().parse(req.body);await requireKnownBChatMember(userId,recipientUserId);
  const c=await db.chatConversation.upsert({where:{directKey:directKey(userId,recipientUserId)},update:{},create:{directKey:directKey(userId,recipientUserId),participants:{create:[{userId},{userId:recipientUserId}]}},select:{id:true}});return reply.code(201).send({conversationId:c.id});
 });
 app.get(base+'/conversations/:conversationId/messages',async req=>{
  const {userId}=await requireSocialAuth(req);const {conversationId}=cp.parse(req.params);const ms=await membership(conversationId,userId);const g=await info(conversationId);const s=await state(userId);
  const {after,before,limit}=z.object({after:id.optional(),before:id.optional(),limit:z.coerce.number().int().min(1).max(100).default(50)}).parse(req.query);
  if(after&&before)throw bad('Choose a single pagination direction');let filter={};
  if(after||before){const cursor=await db.chatMessage.findFirst({where:{id:after??before,conversationId}});if(!cursor)throw bad('Invalid cursor');filter=after?cursorAfter(cursor.createdAt,cursor.id):{OR:[{createdAt:{lt:cursor.createdAt}},{createdAt:cursor.createdAt,id:{lt:cursor.id}}]};}
  const forward=!!after||base==='/v1/bazchat';const pref=s.chats[conversationId]??{};
  const where={AND:[{conversationId},g&&g.type!=='direct'?{createdAt:{gte:ms.joinedAt}}:{},pref.clearedBefore?{createdAt:{gt:new Date(pref.clearedBefore)}}:{},filter]};
  const rows=await db.chatMessage.findMany({where,orderBy:[{createdAt:forward?'asc':'desc'},{id:forward?'asc':'desc'}],take:limit+1,include:{replyTo:true}});
  const page=rows.slice(0,limit);const participants=await db.chatParticipant.findMany({where:{conversationId},select:{userId:true,lastReadAt:true}});
  const cache=await projection(page,participants);
  const messages=await Promise.all(page.filter(m=>!pref.hiddenMessages?.includes(m.id)).map(m=>publicMessage(m,userId,participants,cache)));
  const typing=await db.bChatRecord.findMany({where:{kind:'TYPING',scopeId:conversationId,ownerUserId:{not:userId},expiresAt:{gt:new Date()}},select:{ownerUserId:true}});
  return {messages:forward?messages:messages.reverse(),hasMore:rows.length>limit,nextCursor:page.at(-1)?.id??null,typing:typing.map(r=>r.ownerUserId)};
 });
 app.post(base+'/conversations/:conversationId/messages',{config:{rateLimit:{max:60,timeWindow:'1 minute'}}},async(req,reply)=>{const {userId}=await requireSocialAuth(req);const {conversationId}=cp.parse(req.params);const r=await send(conversationId,userId,sendSchema.parse(req.body));return reply.code(r.inserted?201:200).send({message:r.message});});
 app.post(base+'/conversations/:conversationId/read',async req=>{
  const {userId}=await requireSocialAuth(req);const {conversationId}=cp.parse(req.params);if((await messageRequest(userId,conversationId))?.pending)throw bad('Accept this message request before marking it read',403);const m=await membership(conversationId,userId);const now=new Date();await db.chatParticipant.update({where:{conversationId_userId:{conversationId,userId}},data:{lastReadAt:now>m.lastReadAt?now:m.lastReadAt}});
  await changeState(userId,s=>({...s,chats:{...s.chats,[conversationId]:{...s.chats[conversationId],unread:false}}}));return {read:true};
 });
 app.delete(base+'/conversations/:conversationId/messages/:messageId',async req=>{
  const {userId}=await requireSocialAuth(req);const {conversationId,messageId}=mp.parse(req.params);const {message}=await messageAccess(conversationId,messageId,userId);const g=await info(conversationId);
  if(message.senderUserId!==userId&&!g?.admins.includes(userId))throw bad('Only the sender or a group admin may delete this message',403);
  if(message.senderUserId===userId&&Date.now()-message.createdAt.getTime()>24*60*60_000)throw bad('Delete for everyone is available for 24 hours. You can still delete it for yourself.',409);
  await db.chatMessage.update({where:{id:messageId},data:{deletedAt:new Date(),body:'',assetId:null}});await db.bChatRecord.deleteMany({where:{id:'message:'+messageId}});return {deleted:true};
 });
 }
 const base='/v1/bchat/v2';
 app.patch(base+'/conversations/:conversationId/preferences',async req=>{const {userId}=await requireSocialAuth(req);const {conversationId}=cp.parse(req.params);await membership(conversationId,userId);const p=chatPrefsSchema.parse(req.body);
  const s=await changeState(userId,s=>{if(p.pinned&&!s.chats[conversationId]?.pinned&&Object.values(s.chats).filter(c=>c.pinned).length>=10)throw bad('You can pin up to ten chats');return {...s,chats:{...s.chats,[conversationId]:{...s.chats[conversationId],...p}}};});return {prefs:s.chats[conversationId]};});
 app.post(base+'/conversations/:conversationId/clear',async req=>{const {userId}=await requireSocialAuth(req);const {conversationId}=cp.parse(req.params);await membership(conversationId,userId);await changeState(userId,s=>({...s,chats:{...s.chats,[conversationId]:{...s.chats[conversationId],clearedBefore:new Date().toISOString(),hiddenMessages:[],stars:[]}}}));return {cleared:true};});
 app.post(base+'/conversations/:conversationId/messages/:messageId/hide',async req=>{const {userId}=await requireSocialAuth(req);const {conversationId,messageId}=mp.parse(req.params);await messageAccess(conversationId,messageId,userId);await changeState(userId,s=>({...s,chats:{...s.chats,[conversationId]:{...s.chats[conversationId],hiddenMessages:[...new Set([...(s.chats[conversationId]?.hiddenMessages??[]),messageId])].slice(-10000)}}}));return {hidden:true};});
 app.post(base+'/conversations/:conversationId/messages/:messageId/star',async req=>{const {userId}=await requireSocialAuth(req);const {conversationId,messageId}=mp.parse(req.params);await messageAccess(conversationId,messageId,userId);const {starred}=z.object({starred:z.boolean()}).strict().parse(req.body);await changeState(userId,s=>{const cp=s.chats[conversationId]??{};const stars=starred?[...new Set([...(cp.stars??[]),messageId])].slice(-10000):(cp.stars??[]).filter(x=>x!==messageId);return {...s,chats:{...s.chats,[conversationId]:{...cp,stars}}};});return {starred};});
 app.patch(base+'/conversations/:conversationId/messages/:messageId',async req=>{
  const {userId}=await requireSocialAuth(req);const {conversationId,messageId}=mp.parse(req.params);const {body}=z.object({body:z.string().trim().min(1).max(4000)}).strict().parse(req.body);const {message,data}=await messageAccess(conversationId,messageId,userId);
  if(message.senderUserId!==userId||message.deletedAt||data.viewOnce||data.poll||data.event||Date.now()-message.createdAt.getTime()>900000)throw bad('Only your text messages from the last 15 minutes can be edited',403);
  await db.chatMessage.update({where:{id:messageId},data:{body}});await changeMeta(messageId,userId,m=>({...m,editedAt:new Date().toISOString()}),conversationId);return {edited:true};
 });
 app.post(base+'/conversations/:conversationId/messages/:messageId/react',async req=>{
  const {userId}=await requireSocialAuth(req);const {conversationId,messageId}=mp.parse(req.params);const {emoji}=z.object({emoji:z.string().max(16)}).strict().parse(req.body);const {message}=await messageAccess(conversationId,messageId,userId);if(message.deletedAt)throw bad('Message deleted');
  const m=await changeMeta(messageId,message.senderUserId,m=>{const reactions={...m.reactions};if(emoji)reactions[userId]=emoji;else delete reactions[userId];return {...m,reactions};},conversationId);return {reactions:m.reactions};
 });
 app.post(base+'/conversations/:conversationId/messages/:messageId/pin',async req=>{
  const {userId}=await requireSocialAuth(req);const {conversationId,messageId}=mp.parse(req.params);const {hours}=z.object({hours:z.union([z.literal(0),z.literal(24),z.literal(168),z.literal(720)])}).strict().parse(req.body);const {message}=await messageAccess(conversationId,messageId,userId);const g=await info(conversationId);if(g?.sendMessages==='admins'&&!g.admins.includes(userId))throw bad('Only admins can pin messages',403);
  await changeMeta(messageId,message.senderUserId,m=>({...m,pinnedUntil:hours?new Date(Date.now()+hours*3600000).toISOString():undefined}),conversationId);return {pinned:!!hours};
 });
 app.post(base+'/conversations/:conversationId/messages/:messageId/vote',async req=>{
  const {userId}=await requireSocialAuth(req);const {conversationId,messageId}=mp.parse(req.params);const {options}=z.object({options:z.array(z.string().uuid()).max(12)}).strict().parse(req.body);const {message}=await messageAccess(conversationId,messageId,userId);
  const m=await changeMeta(messageId,message.senderUserId,m=>{if(!m.poll||message.deletedAt)throw bad('Poll unavailable');if((!m.poll.multiple&&options.length>1)||options.some(x=>!m.poll!.options.some(o=>o.id===x)))throw bad('Invalid vote');if(m.poll.endsAt&&Date.parse(m.poll.endsAt)<=Date.now())throw bad('This poll is closed',409);return {...m,poll:{...m.poll,votes:{...m.poll.votes,[userId]:[...new Set(options)]}}};},conversationId);return {poll:m.poll?publicPoll(m.poll,userId):null};
 });
 app.post(base+'/conversations/:conversationId/messages/:messageId/rsvp',async req=>{const {userId}=await requireSocialAuth(req);const {conversationId,messageId}=mp.parse(req.params);const {response}=z.object({response:z.enum(['yes','maybe','no'])}).strict().parse(req.body);const {message}=await messageAccess(conversationId,messageId,userId);const m=await changeMeta(messageId,message.senderUserId,m=>{if(!m.event||message.deletedAt)throw bad('Event unavailable');return {...m,event:{...m.event,responses:{...m.event.responses,[userId]:response}}};},conversationId);return {event:m.event};});
 app.patch(base+'/conversations/:conversationId/messages/:messageId/location',async req=>{
  const {userId}=await requireSocialAuth(req);const {conversationId,messageId}=mp.parse(req.params);const p=z.object({latitude:z.number().min(-90).max(90),longitude:z.number().min(-180).max(180),stop:z.boolean().default(false)}).strict().parse(req.body);const {message}=await messageAccess(conversationId,messageId,userId);
  if(message.senderUserId!==userId)throw bad('Only the sender can update location',403);await changeMeta(messageId,userId,m=>{if(!m.location?.liveUntil||Date.parse(m.location.liveUntil)<Date.now())throw bad('Live location has ended');return {...m,location:{...m.location,latitude:p.latitude,longitude:p.longitude,updatedAt:new Date().toISOString(),...p.stop?{liveUntil:new Date().toISOString()}: {}}};},conversationId);return {updated:true};
 });
 app.post(base+'/conversations/:conversationId/messages/:messageId/open',async req=>{
  const {userId}=await requireSocialAuth(req);const {conversationId,messageId}=mp.parse(req.params);const {message}=await messageAccess(conversationId,messageId,userId);if(message.senderUserId===userId)throw bad('A sender cannot consume a recipient view');
  await changeMeta(messageId,message.senderUserId,m=>{if(!m.viewOnce||m.openedBy?.includes(userId)||message.deletedAt)throw bad('This media has already been opened or is unavailable',409);return {...m,openedBy:[...(m.openedBy??[]),userId]};},conversationId);
  if(!message.assetId)throw bad('Media unavailable',404);const a=await readyAsset(message.assetId);return {attachment:{...serializeAsset(a),name:message.attachmentName??'View once',url:await viewOnceUrl(a,userId)}};
 });
 app.post(base+'/conversations/:conversationId/messages/:messageId/forward',async req=>{
  const {userId}=await requireSocialAuth(req);const {conversationId,messageId}=mp.parse(req.params);const {targets}=z.object({targets:z.array(id).min(1).max(5)}).strict().parse(req.body);const {message,data}=await messageAccess(conversationId,messageId,userId);const g=await info(conversationId);
  if(message.deletedAt||data.viewOnce||data.poll||data.event||g?.advancedPrivacy)throw bad('This message cannot be forwarded',403);
  for(const target of new Set(targets))await canSend(target,userId);
  for(const target of new Set(targets))await send(target,userId,sendSchema.parse({body:message.body,assetId:message.assetId??undefined,attachmentName:message.attachmentName??undefined,clientNonce:crypto.randomUUID()}),message);return {forwarded:new Set(targets).size};
 });
 app.get(base+'/conversations/:conversationId/export',async req=>{
  const {userId}=await requireSocialAuth(req);const {conversationId}=cp.parse(req.params);const m=await membership(conversationId,userId);const g=await info(conversationId);if(g?.advancedPrivacy)throw bad('Chat export is disabled by advanced chat privacy',403);
  const rows=await db.chatMessage.findMany({where:{conversationId,...g&&g.type!=='direct'?{createdAt:{gte:m.joinedAt}}:{}},orderBy:[{createdAt:'asc'},{id:'asc'}],take:10000,include:{replyTo:true}});const s=await state(userId);const p=s.chats[conversationId]??{};
  const messages=await Promise.all(rows.filter(x=>!p.hiddenMessages?.includes(x.id)&&(!p.clearedBefore||x.createdAt>new Date(p.clearedBefore))).map(x=>publicMessage(x,userId)));
  return {conversationId,messages:messages.filter(x=>!x.meta.viewOnce&&!x.deletedAt),exportedAt:new Date().toISOString(),limit:10000};
 });
 app.post(base+'/conversations/:conversationId/typing',async req=>{const {userId}=await requireSocialAuth(req);const {conversationId}=cp.parse(req.params);await membership(conversationId,userId);const {typing}=z.object({typing:z.boolean()}).strict().parse(req.body);await db.bChatRecord.upsert({where:{id:'typing:'+conversationId+':'+userId},create:{id:'typing:'+conversationId+':'+userId,kind:'TYPING',ownerUserId:userId,scopeId:conversationId,data:{},expiresAt:new Date(Date.now()+(typing?7000:0))},update:{expiresAt:new Date(Date.now()+(typing?7000:0))}});return {typing};});
 app.post(base+'/groups',async(req,reply)=>{
  const {userId}=await requireSocialAuth(req);const p=groupSchema.parse(req.body);const ids=[...new Set([userId,...p.memberIds])];
  for(const member of ids.filter(x=>x!==userId)){await requireKnownBChatMember(userId,member);const s=await state(member);if(s.prefs.groups==='contacts'&&!s.contacts.some(c=>c.userId===userId))throw bad('A selected member only accepts groups from their contacts. Share an invite link instead.',403);}
  const c=await db.$transaction(async tx=>{const c=await tx.chatConversation.create({data:{directKey:'group:'+crypto.randomUUID(),participants:{create:ids.map(userId=>({userId}))}}});const data:GroupInfo={type:p.type,name:p.name,description:p.description,creatorId:userId,admins:[userId],editInfo:'admins',sendMessages:p.type==='announcement'?'admins':'all',approveMembers:false,inviteToken:crypto.randomUUID(),disappearing:0,advancedPrivacy:false};await tx.bChatRecord.create({data:{id:'group:'+c.id,kind:'GROUP',ownerUserId:userId,scopeId:c.id,memberIds:ids,data:json(data)}});return c;});return reply.code(201).send({conversationId:c.id});
 });
 app.patch(base+'/groups/:conversationId',async req=>{
  const {userId}=await requireSocialAuth(req);const {conversationId}=cp.parse(req.params);await membership(conversationId,userId);const g=await info(conversationId);if(!g||g.type==='direct')throw bad('Group unavailable',404);const p=z.object({name:z.string().trim().min(1).max(100),description:z.string().max(1000),editInfo:z.enum(['all','admins']),sendMessages:z.enum(['all','admins']),approveMembers:z.boolean(),disappearing:z.union([z.literal(0),z.literal(86400),z.literal(604800),z.literal(7776000)]),advancedPrivacy:z.boolean()}).strict().partial().parse(req.body);
  if(!g.admins.includes(userId)&&(g.editInfo!=='all'||Object.keys(p).some(k=>k!=='name'&&k!=='description')))throw bad('Only admins can change these settings',403);
  const group=await changeDoc('group:'+conversationId,'GROUP',g.creatorId,()=>g,m=>({...m,...p}),conversationId);return {group};
 });
 app.post(base+'/conversations/:conversationId/privacy',async req=>{const {userId}=await requireSocialAuth(req);const {conversationId}=cp.parse(req.params);await membership(conversationId,userId);const g=await info(conversationId);if(g&&g.type!=='direct'&&!g.admins.includes(userId))throw bad('Only group admins can change privacy',403);const p=z.object({disappearing:z.union([z.literal(0),z.literal(86400),z.literal(604800),z.literal(7776000)]).optional(),advancedPrivacy:z.boolean().optional()}).strict().parse(req.body);const initial:GroupInfo=g??{type:'direct',name:'',description:'',creatorId:userId,admins:[],editInfo:'all',sendMessages:'all',approveMembers:false,inviteToken:null,disappearing:0,advancedPrivacy:false};const group=await changeDoc('group:'+conversationId,'GROUP',userId,()=>initial,m=>({...m,...p}),conversationId);return {group};});
 app.post(base+'/groups/:conversationId/members',async req=>{
  const {userId}=await requireSocialAuth(req);const {conversationId}=cp.parse(req.params);await groupAdmin(conversationId,userId);const {memberId,shareHistory}=z.object({memberId:id,shareHistory:z.boolean().default(false)}).strict().parse(req.body);await requireKnownBChatMember(userId,memberId);const s=await state(memberId);if(s.prefs.groups==='contacts'&&!s.contacts.some(c=>c.userId===userId))throw bad('Share the invite link with this member instead',403);
  if(await db.chatParticipant.count({where:{conversationId}})>=256)throw bad('This group has reached its 256-member limit');
  let joinedAt=new Date();if(shareHistory){const recent=await db.chatMessage.findMany({where:{conversationId,createdAt:{gte:new Date(Date.now()-7*86400000)}},orderBy:{createdAt:'desc'},take:100,select:{createdAt:true}});joinedAt=recent.at(-1)?.createdAt??joinedAt;}
  await db.chatParticipant.upsert({where:{conversationId_userId:{conversationId,userId:memberId}},update:{},create:{conversationId,userId:memberId,joinedAt}});return {added:true};
 });
 app.delete(base+'/groups/:conversationId/members/:memberId',async req=>{const {userId}=await requireSocialAuth(req);const {conversationId,memberId}=cp.extend({memberId:id}).parse(req.params);const g=await groupAdmin(conversationId,userId);if(g.creatorId===memberId)throw bad('Transfer ownership before removing the group creator');await db.chatParticipant.deleteMany({where:{conversationId,userId:memberId}});await changeDoc('group:'+conversationId,'GROUP',g.creatorId,()=>g,g=>({...g,admins:g.admins.filter(x=>x!==memberId)}));return {removed:true};});
 app.post(base+'/groups/:conversationId/admin',async req=>{const {userId}=await requireSocialAuth(req);const {conversationId}=cp.parse(req.params);const g=await groupAdmin(conversationId,userId);const {memberId,admin}=z.object({memberId:id,admin:z.boolean()}).strict().parse(req.body);await membership(conversationId,memberId);if(memberId===g.creatorId&&!admin)throw bad('The creator remains an admin');await changeDoc('group:'+conversationId,'GROUP',g.creatorId,()=>g,g=>({...g,admins:admin?[...new Set([...g.admins,memberId])]:g.admins.filter(x=>x!==memberId)}));return {updated:true};});
 app.post(base+'/groups/:conversationId/invite',async req=>{const {userId}=await requireSocialAuth(req);const {conversationId}=cp.parse(req.params);const g=await groupAdmin(conversationId,userId);const group=await changeDoc('group:'+conversationId,'GROUP',g.creatorId,()=>g,g=>({...g,inviteToken:crypto.randomUUID()}));return {token:group.inviteToken};});
 app.post(base+'/groups/:conversationId/leave',async req=>{const {userId}=await requireSocialAuth(req);const {conversationId}=cp.parse(req.params);const g=await info(conversationId);await membership(conversationId,userId);if(!g||g.type==='direct')throw bad('This is not a group');const remaining=await db.chatParticipant.findMany({where:{conversationId,userId:{not:userId}},select:{userId:true}});await db.$transaction(async tx=>{await tx.chatParticipant.delete({where:{conversationId_userId:{conversationId,userId}}});if(remaining.length){const successor=g.admins.find(x=>x!==userId&&remaining.some(p=>p.userId===x))??remaining[0]!.userId;const admins=g.admins.filter(x=>x!==userId);await tx.bChatRecord.update({where:{id:'group:'+conversationId},data:{ownerUserId:g.creatorId===userId?successor:g.creatorId,data:json({...g,creatorId:g.creatorId===userId?successor:g.creatorId,admins:admins.length?admins:[successor]}),version:{increment:1}}});}else{await tx.bChatRecord.deleteMany({where:{scopeId:conversationId}});await tx.chatConversation.delete({where:{id:conversationId}});}});return {left:true};});
 app.get(base+'/invites/:token',async req=>{await requireSocialAuth(req);const {token}=z.object({token:z.string().uuid()}).parse(req.params);const row=await db.bChatRecord.findFirst({where:{kind:'GROUP',data:{path:['inviteToken'],equals:token}}});if(!row)throw bad('Invite link is invalid or expired',404);const g=row.data as unknown as GroupInfo;return {name:g.name,description:g.description,conversationId:row.scopeId,requiresApproval:g.approveMembers};});
 app.post(base+'/invites/:token/join',async req=>{const {userId}=await requireSocialAuth(req);const {token}=z.object({token:z.string().uuid()}).parse(req.params);const row=await db.bChatRecord.findFirst({where:{kind:'GROUP',data:{path:['inviteToken'],equals:token}}});if(!row?.scopeId)throw bad('Invite link is invalid or expired',404);const g=row.data as unknown as GroupInfo;await checkPair(userId,g.creatorId);if(await db.chatParticipant.count({where:{conversationId:row.scopeId}})>=256)throw bad('Group is full');if(g.approveMembers){await db.bChatRecord.upsert({where:{id:'join:'+row.scopeId+':'+userId},update:{},create:{id:'join:'+row.scopeId+':'+userId,kind:'JOIN',ownerUserId:userId,scopeId:row.scopeId,data:{}}});return {pending:true};}await db.chatParticipant.upsert({where:{conversationId_userId:{conversationId:row.scopeId,userId}},update:{},create:{conversationId:row.scopeId,userId}});return {conversationId:row.scopeId};});
 app.get(base+'/groups/:conversationId/requests',async req=>{const {userId}=await requireSocialAuth(req);const {conversationId}=cp.parse(req.params);await groupAdmin(conversationId,userId);const rows=await db.bChatRecord.findMany({where:{kind:'JOIN',scopeId:conversationId},take:100});return {requests:await Promise.all(rows.map(r=>db.user.findUnique({where:{id:r.ownerUserId},select:pselect})))};});
 app.post(base+'/groups/:conversationId/requests/:memberId',async req=>{const {userId}=await requireSocialAuth(req);const {conversationId,memberId}=cp.extend({memberId:id}).parse(req.params);await groupAdmin(conversationId,userId);const {approve}=z.object({approve:z.boolean()}).strict().parse(req.body);const r=await doc('join:'+conversationId+':'+memberId);if(!r)throw bad('Join request not found',404);if(approve){await checkPair(userId,memberId);await db.chatParticipant.upsert({where:{conversationId_userId:{conversationId,userId:memberId}},update:{},create:{conversationId,userId:memberId}});}await db.bChatRecord.deleteMany({where:{id:'join:'+conversationId+':'+memberId}});return {approved:approve};});
}
