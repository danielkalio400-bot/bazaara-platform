import { db, Prisma } from '@bazaara/db';
import { AppError } from '../errors.js';
import { DEFAULT_PREFS, type Preferences, type Contact, type ChatPreferences, type GroupInfo, type MessageMeta } from '../../../../packages/bchat-core/src/index.js';

export { db };
export const bad=(message:string,status=400)=>new AppError(status===404?'NOT_FOUND':status===403?'FORBIDDEN':'BAD_REQUEST',message,status);
export const json=(value:unknown)=>value as Prisma.InputJsonValue;
export type UserState={prefs:Preferences;contacts:Contact[];chats:Record<string,ChatPreferences>;statusMuted:string[];channelMuted:string[];callHidden:string[]};
export const initialState=():UserState=>({prefs:{...DEFAULT_PREFS,statusContacts:[]},contacts:[],chats:{},statusMuted:[],channelMuted:[],callHidden:[]});
export async function doc<T>(id:string):Promise<T|null>{const r=await db.bChatRecord.findUnique({where:{id}});return r?r.data as unknown as T:null;}
export async function createDoc(kind:string,ownerUserId:string,data:unknown,scopeId?:string,memberIds:string[]=[],expiresAt?:Date,id:string=crypto.randomUUID()) {
  return db.bChatRecord.create({data:{id,kind,ownerUserId,scopeId,memberIds,data:json(data),expiresAt}});
}
/** Compare-and-swap protects per-user settings and shared reactions from lost updates. */
export async function changeDoc<T>(id:string,kind:string,owner:string,initial:()=>T,change:(state:T)=>T|Promise<T>,scopeId?:string):Promise<T>{
  for(let attempt=0;attempt<8;attempt++){
    let row=await db.bChatRecord.findUnique({where:{id}});
    if(!row){try{row=await createDoc(kind,owner,initial(),scopeId,[],undefined,id);}catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&e.code==='P2002')continue;throw e;}}
    const next=await change(structuredClone(row.data) as T);
    const r=await db.bChatRecord.updateMany({where:{id,version:row.version},data:{data:json(next),version:{increment:1}}});
    if(r.count)return next;
  }
  throw bad('Another device changed this item. Please retry.',409);
}
export async function state(userId:string):Promise<UserState>{return await doc<UserState>('prefs:'+userId)??initialState();}
export const changeState=(userId:string,fn:(s:UserState)=>UserState|Promise<UserState>)=>changeDoc('prefs:'+userId,'PREFS',userId,initialState,fn);
export const info=(id:string)=>doc<GroupInfo>('group:'+id);
export const meta=(id:string)=>doc<MessageMeta>('message:'+id);
export const changeMeta=(id:string,owner:string,fn:(m:MessageMeta)=>MessageMeta|Promise<MessageMeta>,conversationId:string)=>changeDoc<MessageMeta>('message:'+id,'MESSAGE',owner,()=>({}),fn,conversationId);
export async function membership(conversationId:string,userId:string){
  const m=await db.chatParticipant.findUnique({where:{conversationId_userId:{conversationId,userId}}});
  if(!m)throw bad('Conversation not found',404);return m;
}
export async function groupAdmin(conversationId:string,userId:string){await membership(conversationId,userId);const g=await info(conversationId);if(!g||!g.admins.includes(userId))throw bad('Only group admins can do this',403);return g;}
export async function checkPair(a:string,b:string){
  const blocked=await db.socialBlock.findFirst({where:{OR:[{blockerUserId:a,blockedUserId:b},{blockerUserId:b,blockedUserId:a}]}});
  if(blocked)throw bad('Messaging is unavailable for this contact',403);
}
export async function messageAccess(conversationId:string,messageId:string,userId:string){
  const m=await membership(conversationId,userId);
  const message=await db.chatMessage.findFirst({where:{id:messageId,conversationId}});
  if(!message)throw bad('Message not found',404);
  const g=await info(conversationId);
  if(g&&g.type!=='direct'&&message.createdAt<m.joinedAt)throw bad('Message not found',404);
  const data=await meta(messageId)??{};
  if(data.expiresAt&&Date.parse(data.expiresAt)<=Date.now())throw bad('Message has expired',404);
  return {message,data};
}

/** Knowing a public Social handle is not permission to discover an unknown BChat account. */
export async function requireKnownBChatMember(userId:string,targetUserId:string,phone?:string){
 if(targetUserId===userId)throw bad('Choose another BChat member');await checkPair(userId,targetUserId);
 const target=await db.user.findUnique({where:{id:targetUserId},select:{status:true}});if(target?.status!=='ACTIVE')throw bad('BChat member unavailable',404);
 const own=await state(userId);if(own.contacts.some(c=>c.userId===targetUserId))return;
 if(await db.bChatRecord.findFirst({where:{id:'bchat-phone:'+userId+':'+targetUserId,ownerUserId:userId,expiresAt:{gt:new Date()}}}))return;
 if(await db.chatConversation.findFirst({where:{AND:[{participants:{some:{userId}}},{participants:{some:{userId:targetUserId}}}]},select:{id:true}}))return;
 const exact=phone?.replace(/[\s()-]/g,'');if(exact&&/^\+[1-9][0-9]{5,14}$/.test(exact)&&await db.userPhone.findFirst({where:{userId:targetUserId,e164:exact,verifiedAt:{not:null}}}))return;
 throw bad('Find an unknown BChat member by their complete verified phone number first',403);
}
