/** Unknown messages stay reviewable; filtering never silently deletes content. */
import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {requireSocialAuth} from './common.js';
import {db,doc,createDoc,changeDoc,state,membership,bad} from './bchat-store.js';
type Request={pending:boolean;senderUserId:string;signals:string[];acceptedAt?:string};
const key=(u:string,c:string)=>'bchat-request:'+u+':'+c;
export async function messageRequest(u:string,c:string){const s=await state(u);if(!s.prefs.spamFiltering)return null;return doc<Request>(key(u,c));}
export async function classifyUnknownMessage(u:string,sender:string,c:string,body:string){
 const s=await state(u);if(!s.prefs.spamFiltering||s.contacts.some(x=>x.userId===sender))return false;
 const old=await doc<Request>(key(u,c));if(old?.acceptedAt)return false;
 // A reply to a conversation the recipient already initiated is not an unknown request.
 if(await db.chatMessage.count({where:{conversationId:c,senderUserId:u}}))return false;
 const links=body.match(/https?:\/\/\S+/gi)??[],signals=['Unknown sender'];
 if(links.length>2)signals.push('Several external links');
 if(/(?:password|one.time.code|otp).{0,35}(?:send|share|give)|(?:send|share|give).{0,35}(?:password|one.time.code|otp)/i.test(body))signals.push('Requests a sign-in secret');
 if(/(?:won|winner|free prize|guaranteed profit|double your money)/i.test(body))signals.push('Possible promotional or financial claim');
 await changeDoc<Request>(key(u,c),'BCHAT_MESSAGE_REQUEST',u,()=>({pending:true,senderUserId:sender,signals}),v=>v.acceptedAt?v:{...v,pending:true,signals:[...new Set([...v.signals,...signals])]},c);
 return true;
}
export async function bchatSafetyRoutes(app:FastifyInstance){
 app.post('/v1/bchat/v2/conversations/:conversationId/request/accept',async req=>{const {userId}=await requireSocialAuth(req);const {conversationId}=z.object({conversationId:z.string().min(5).max(100)}).parse(req.params);await membership(conversationId,userId);const r=await doc<Request>(key(userId,conversationId));if(!r)throw bad('No message request for this conversation',404);await changeDoc<Request>(key(userId,conversationId),'BCHAT_MESSAGE_REQUEST',userId,()=>r,v=>({...v,pending:false,acceptedAt:new Date().toISOString()}),conversationId);return {accepted:true};});
}
