import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {requireSocialAuth,excludedUserIds} from './common.js';
import {db,bad,json,doc,info,state,membership,groupAdmin,changeDoc,createDoc,checkPair} from './bchat-store.js';
import {id} from './bchat-schemas.js';
import {publicMessage} from './bchat-messaging.js';
import type {GroupInfo} from '../../../../packages/bchat-core/src/index.js';
const base='/v1/bchat/v2';
const entity=z.object({entityId:id});
export type CommunityData={name:string;description:string;groupIds:string[];announcementId:string;admins:string[];inviteToken:string};
async function community(id:string,userId:string,admin=false){
 const r=await db.bChatRecord.findUnique({where:{id}});
 if(!r||r.kind!=='COMMUNITY'||!r.memberIds.includes(userId))throw bad('Community unavailable',404);
 const c=r.data as unknown as CommunityData;
 if(admin&&!c.admins.includes(userId))throw bad('Only community admins may do this',403);
 return {r,c};
}
export async function communityMembers(id:string,userId:string,add:boolean){
 for(let i=0;i<8;i++){
  const r=await db.bChatRecord.findUnique({where:{id}});if(!r||r.kind!=='COMMUNITY')throw bad('Community unavailable',404);
  const c=r.data as unknown as CommunityData;
  const members=add?[...new Set([...r.memberIds,userId])]:r.memberIds.filter(x=>x!==userId);
  if(members.length>2000)throw bad('This community has reached its 2,000-member limit');
  const ok=await db.$transaction(async tx=>{
   const res=await tx.bChatRecord.updateMany({where:{id,version:r.version},data:{memberIds:members,version:{increment:1}}});
   if(!res.count)return false;
   if(c.announcementId){if(add)await tx.chatParticipant.upsert({where:{conversationId_userId:{conversationId:c.announcementId,userId}},update:{},create:{conversationId:c.announcementId,userId}});else await tx.chatParticipant.deleteMany({where:{conversationId:c.announcementId,userId}});}
   return true;
  });
  if(ok)return;
 }throw bad('Community changed; please retry',409);
}
export async function bchatExtrasRoutes(app:FastifyInstance){
 app.get(base+'/search',async req=>{
  const {userId}=await requireSocialAuth(req);
  const {q,conversationId,kind}=z.object({q:z.string().trim().min(2).max(100),conversationId:id.optional(),kind:z.enum(['all','media','links','documents','polls','events','audio','video']).default('all')}).parse(req.query);
  const memberships=await db.chatParticipant.findMany({where:{userId,...conversationId?{conversationId}:{}},select:{conversationId:true,joinedAt:true}});
  if(conversationId&&!memberships.length)throw bad('Conversation not found',404);
  const s=await state(userId),conversationIds=memberships.map(x=>x.conversationId);
  const pattern='%'+q.replace(/[\\%_]/g,'\\$&')+'%';
  const metadata=conversationIds.length?await db.$queryRaw<Array<{messageId:string}>>`SELECT substring(id from 9) AS "messageId" FROM "BChatRecord" WHERE kind='MESSAGE' AND "scopeId"=ANY(${conversationIds}::text[]) AND (data#>>'{poll,question}' ILIKE ${pattern} OR data#>>'{event,title}' ILIKE ${pattern}) LIMIT 500`:[];
  const candidates=await db.chatMessage.findMany({where:{conversationId:{in:conversationIds},deletedAt:null,OR:[{body:{contains:q,mode:'insensitive'}},{attachmentName:{contains:q,mode:'insensitive'}},{id:{in:metadata.map(x=>x.messageId)}}],...kind==='media'?{assetId:{not:null}}:kind==='documents'?{assetId:{not:null},NOT:[{attachmentType:{startsWith:'image/'}},{attachmentType:{startsWith:'video/'}},{attachmentType:{startsWith:'audio/'}}]}:kind==='audio'?{attachmentType:{startsWith:'audio/'}}:kind==='video'?{attachmentType:{startsWith:'video/'}}:{}},orderBy:{createdAt:'desc'},take:500,include:{replyTo:true}});
  const messages=[];
  for(const m of candidates){const p=s.chats[m.conversationId]??{};const g=await info(m.conversationId);const membership=memberships.find(x=>x.conversationId===m.conversationId)!;
   if(g&&g.type!=='direct'&&m.createdAt<membership.joinedAt||p.hiddenMessages?.includes(m.id)||p.clearedBefore&&m.createdAt<=new Date(p.clearedBefore)||kind==='links'&&!/https?:\/\//.test(m.body))continue;
   const result=await publicMessage(m,userId);if(!result.deletedAt&&!result.meta.viewOnce&&(kind!=='polls'||result.meta.poll)&&(kind!=='events'||result.meta.event))messages.push(result);
   if(messages.length>=100)break;
  }return {messages,limit:100};
 });
 app.get(base+'/quick-replies',async req=>{const {userId}=await requireSocialAuth(req);const rows=await db.bChatRecord.findMany({where:{kind:'QUICK_REPLY',ownerUserId:userId},orderBy:{createdAt:'asc'},take:100});return {replies:rows.map(x=>({id:x.id,...x.data as {title:string;body:string}}))};});
 app.post(base+'/quick-replies',async(req,reply)=>{const {userId}=await requireSocialAuth(req);const p=z.object({title:z.string().trim().min(1).max(100),body:z.string().trim().min(1).max(4000)}).strict().parse(req.body);
  if(await db.bChatRecord.count({where:{kind:'QUICK_REPLY',ownerUserId:userId}})>=100)throw bad('You can save up to 100 quick replies');
  const r=await createDoc('QUICK_REPLY',userId,p);return reply.code(201).send({reply:{id:r.id,...p}});
 });
 app.delete(base+'/quick-replies/:entityId',async req=>{const {userId}=await requireSocialAuth(req);const {entityId}=entity.parse(req.params);await db.bChatRecord.deleteMany({where:{id:entityId,kind:'QUICK_REPLY',ownerUserId:userId}});return {deleted:true};});
 app.get(base+'/statuses/:entityId/views',async req=>{const {userId}=await requireSocialAuth(req);const {entityId}=entity.parse(req.params);const r=await db.bChatRecord.findUnique({where:{id:entityId}});if(!r||r.kind!=='STATUS'||r.ownerUserId!==userId||!r.expiresAt||r.expiresAt<=new Date())throw bad('Status unavailable',404);const d=r.data as {views:string[];reactions:Record<string,string>};const views=await db.user.findMany({where:{id:{in:d.views}},select:{id:true,displayName:true,socialProfile:{select:{handle:true}}}});return {viewers:views.map(v=>({...v,reaction:d.reactions[v.id]}))};});
 app.post(base+'/groups/:conversationId/transfer',async req=>{const {userId}=await requireSocialAuth(req);const {conversationId}=z.object({conversationId:id}).parse(req.params);const g=await groupAdmin(conversationId,userId);if(g.creatorId!==userId)throw bad('Only the group owner can transfer ownership',403);const {memberId}=z.object({memberId:id}).strict().parse(req.body);await membership(conversationId,memberId);await db.bChatRecord.update({where:{id:'group:'+conversationId},data:{ownerUserId:memberId,data:json({...g,creatorId:memberId,admins:[...new Set([...g.admins,memberId])]}),version:{increment:1}}});return {transferred:true};});
 app.delete(base+'/groups/:conversationId',async req=>{const {userId}=await requireSocialAuth(req);const {conversationId}=z.object({conversationId:id}).parse(req.params);const g=await groupAdmin(conversationId,userId);if(g.creatorId!==userId)throw bad('Only the owner can delete this group',403);if(g.type==='announcement'&&g.communityId)throw bad('Delete the community before deleting its announcement group',409);await db.$transaction(async tx=>{await tx.bChatRecord.deleteMany({where:{scopeId:conversationId}});await tx.chatConversation.delete({where:{id:conversationId}});});return {deleted:true};});
 app.get(base+'/channels/:entityId',async req=>{const {userId}=await requireSocialAuth(req);const {entityId}=entity.parse(req.params);const r=await db.bChatRecord.findUnique({where:{id:entityId}});if(!r||r.kind!=='CHANNEL'||(await excludedUserIds(userId)).includes(r.ownerUserId))throw bad('Channel unavailable',404);const c=r.data as {name:string;description:string;admins:string[];mutedBy:string[]};return {channel:{id:r.id,ownerUserId:r.ownerUserId,name:c.name,description:c.description,admins:c.admins,muted:c.mutedBy.includes(userId),followers:r.memberIds.length,following:r.memberIds.includes(userId),createdAt:r.createdAt}};});
 app.post(base+'/channels/:entityId/admin',async req=>{const {userId}=await requireSocialAuth(req);const {entityId}=entity.parse(req.params);const {memberId,admin}=z.object({memberId:id,admin:z.boolean()}).strict().parse(req.body);const r=await db.bChatRecord.findUnique({where:{id:entityId}});if(!r||r.kind!=='CHANNEL'||r.ownerUserId!==userId)throw bad('Only the channel owner can manage admins',403);if(!r.memberIds.includes(memberId))throw bad('Choose a member following this channel');if(memberId===userId&&!admin)throw bad('The owner remains an admin');await checkPair(userId,memberId);await changeDoc(entityId,'CHANNEL',userId,()=>({admins:[] as string[]}),d=>({...d,admins:admin?[...new Set([...d.admins,memberId])]:d.admins.filter(x=>x!==memberId)}));return {updated:true};});
 app.post(base+'/channels/:entityId/transfer',async req=>{const {userId}=await requireSocialAuth(req);const {entityId}=entity.parse(req.params);const {memberId}=z.object({memberId:id}).strict().parse(req.body);const r=await db.bChatRecord.findUnique({where:{id:entityId}});if(!r||r.kind!=='CHANNEL'||r.ownerUserId!==userId||!r.memberIds.includes(memberId))throw bad('Choose a following member; only the owner can transfer this channel',403);const d=r.data as {admins:string[]};await db.bChatRecord.update({where:{id:entityId},data:{ownerUserId:memberId,data:json({...d,admins:[...new Set([...d.admins,memberId])]}),version:{increment:1}}});return {transferred:true};});
 app.get(base+'/communities/:entityId/groups',async req=>{const {userId}=await requireSocialAuth(req);const {entityId}=entity.parse(req.params);const {c}=await community(entityId,userId);const groups=[];for(const gid of c.groupIds){const g=await info(gid);if(!g)continue;groups.push({id:gid,name:g.name,description:g.description,type:g.type,requiresApproval:g.approveMembers,member:!!await db.chatParticipant.findUnique({where:{conversationId_userId:{conversationId:gid,userId}}})});}return {groups};});
 app.post(base+'/communities/:entityId/groups/:groupId/join',async req=>{const {userId}=await requireSocialAuth(req);const {entityId,groupId}=entity.extend({groupId:id}).parse(req.params);const {c}=await community(entityId,userId);if(!c.groupIds.includes(groupId))throw bad('Group unavailable',404);const g=await info(groupId);if(!g)throw bad('Group unavailable',404);await checkPair(userId,g.creatorId);if(await db.chatParticipant.count({where:{conversationId:groupId}})>=256&&g.type!=='announcement')throw bad('Group is full');if(g.approveMembers){await db.bChatRecord.upsert({where:{id:'join:'+groupId+':'+userId},update:{},create:{id:'join:'+groupId+':'+userId,kind:'JOIN',ownerUserId:userId,scopeId:groupId,data:{}}});return {pending:true};}await db.chatParticipant.upsert({where:{conversationId_userId:{conversationId:groupId,userId}},update:{},create:{conversationId:groupId,userId}});return {conversationId:groupId};});
 app.get(base+'/community-invites/:token',async req=>{const {userId}=await requireSocialAuth(req);const {token}=z.object({token:z.string().uuid()}).parse(req.params);const r=await db.bChatRecord.findFirst({where:{kind:'COMMUNITY',data:{path:['inviteToken'],equals:token}}});if(!r||(await excludedUserIds(userId)).includes(r.ownerUserId))throw bad('Invite unavailable',404);const d=r.data as unknown as CommunityData;return {communityId:r.id,name:d.name,description:d.description};});
 app.post(base+'/communities/:entityId/invite',async req=>{const {userId}=await requireSocialAuth(req);const {entityId}=entity.parse(req.params);const {r,c}=await community(entityId,userId,true);const result=await changeDoc<CommunityData>(entityId,'COMMUNITY',r.ownerUserId,()=>c,d=>({...d,inviteToken:crypto.randomUUID()}));return {token:result.inviteToken};});
}
