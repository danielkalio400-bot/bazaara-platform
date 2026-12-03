/** Content-free, durable change feed shared by signed-in devices and API instances. */
import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {PassThrough} from 'node:stream';
import {requireSocialAuth} from './common.js';
import {resolveAuth} from '../auth.js';
import {db,createDoc,bad} from './bchat-store.js';
const base='/v1/bchat/v2/sync';
export async function publishBChatChange(userIds:string[],topic='workspace',conversationId?:string){
 const members=[...new Set(userIds)];if(!members.length)return;
 await createDoc('BCHAT_CHANGE',members[0]!,{topic,...conversationId?{conversationId}:{}},conversationId,members,new Date(Date.now()+7*86400_000),'bcchange_'+crypto.randomUUID());
}
const cursor=(r:{id:string;createdAt:Date})=>r.createdAt.toISOString()+'|'+r.id;
async function changes(userId:string,after:string){
 const [stamp,id]=after.split('|');const valid=stamp&&Number.isFinite(Date.parse(stamp));
 const rows=await db.bChatRecord.findMany({where:{kind:'BCHAT_CHANGE',memberIds:{has:userId},expiresAt:{gt:new Date()},...valid?{OR:[{createdAt:{gt:new Date(stamp)}},{createdAt:new Date(stamp),id:{gt:id??''}}]}:{}},orderBy:[{createdAt:'asc'},{id:'asc'}],take:100});
 return {events:rows.map(r=>({id:cursor(r),...r.data as {topic:string;conversationId?:string}})),cursor:rows.length?cursor(rows.at(-1)!):after,hasMore:rows.length===100};
}
export function installBChatSync(app:FastifyInstance){
 app.addHook('onRequest',async req=>{const expected=req.headers['x-bchat-account'];if(expected&&/^\/v1\//.test(req.url)){const a=await requireSocialAuth(req);if(expected!==a.userId)throw bad('The active account changed. Reopen BChat before resuming.',401);}});
 app.addHook('onResponse',async(req,reply)=>{
  if(reply.statusCode>=400||['GET','HEAD','OPTIONS'].includes(req.method)||!/^\/v1\/(?:bchat|bazchat)/.test(req.url)||req.url.includes('/sync/'))return;
  const auth=req.auth;if(!auth)return;
  // Per-chunk and heartbeat traffic does not invalidate entire chat panes.
  if(/\/uploads\/.*\/(?:chunk|content)|\/typing$|\/presence$|\/signals$/.test(req.url))return;
  const p=req.params as {conversationId?:string;entityId?:string;callId?:string};let ids=[auth.userId];
  if(p.conversationId){ids=(await db.chatParticipant.findMany({where:{conversationId:p.conversationId},select:{userId:true}})).map(x=>x.userId);}
  else if(p.entityId||p.callId){const row=await db.bChatRecord.findUnique({where:{id:p.entityId??p.callId!},select:{memberIds:true,ownerUserId:true}});if(row)ids=[row.ownerUserId,...row.memberIds];}
  if(/\/statuses/.test(req.url)){const row=await db.bChatRecord.findUnique({where:{id:'prefs:'+auth.userId}});ids.push(...((row?.data as any)?.contacts??[]).map((c:{userId?:string})=>c.userId).filter(Boolean));}
  await publishBChatChange(ids,'workspace',p.conversationId).catch(e=>app.log.error({err:e},'BChat change notification failed'));
 });
}
export async function bchatSyncRoutes(app:FastifyInstance){
 const streams=new Set<PassThrough>();const perSession=new Map<string,number>();
 app.addHook('onClose',async()=>{for(const s of streams)s.end();streams.clear();});
 app.get(base+'/changes',async req=>{const a=await requireSocialAuth(req);const {after}=z.object({after:z.string().max(200).default('')}).parse(req.query);return changes(a.userId,after);});
 app.get(base+'/stream',async(req,reply)=>{
  const a=await requireSocialAuth(req);if((perSession.get(a.sessionId)??0)>=4)return reply.code(429).send({error:{message:'Close another BChat tab before opening more live connections'}});
  const {after}=z.object({after:z.string().max(200).default('')}).parse(req.query);let position=String(req.headers['last-event-id']??after),busy=false,closed=false,lastAuth=Date.now();
  const stream=new PassThrough();streams.add(stream);perSession.set(a.sessionId,(perSession.get(a.sessionId)??0)+1);
  reply.header('content-type','text/event-stream').header('cache-control','private, no-store').header('x-accel-buffering','no');
  stream.write('retry: 2000\nevent: ready\ndata: {}\n\n');
  const tick=async()=>{if(busy||closed||stream.writableLength>64*1024)return;busy=true;try{
   if(Date.now()-lastAuth>20_000){lastAuth=Date.now();if(!(await resolveAuth(req))){stream.write('event: signed-out\ndata: {}\n\n');stream.end();return;}}
   const result=await changes(a.userId,position);for(const ev of result.events){stream.write('id: '+ev.id+'\nevent: change\ndata: '+JSON.stringify(ev)+'\n\n');}position=result.cursor;
  }catch{stream.end();}finally{busy=false;}};
  const timer=setInterval(()=>void tick(),1500),heartbeat=setInterval(()=>stream.write(': heartbeat\n\n'),15_000);timer.unref?.();heartbeat.unref?.();void tick();
  const cleanup=()=>{if(closed)return;closed=true;clearInterval(timer);clearInterval(heartbeat);streams.delete(stream);perSession.set(a.sessionId,Math.max(0,(perSession.get(a.sessionId)??1)-1));};stream.on('close',cleanup);reply.raw.on('close',()=>{cleanup();stream.destroy();});return reply.send(stream);
 });
}
