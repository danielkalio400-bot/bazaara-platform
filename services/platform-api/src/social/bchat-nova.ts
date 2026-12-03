/** Nova adapter: explicit context selection, typed proposals, and no action execution. */
import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {readFile,mkdir,writeFile,unlink} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {requireSocialAuth} from './common.js';
import {db,bad,createDoc,info,messageAccess,state} from './bchat-store.js';
import {ownedReadyAsset,mediaUrl,readyAsset,reserveLocalFile} from './bchat-media.js';
import {pollSchema,eventSchema} from './bchat-schemas.js';
const base='/v1/bchat/v2/nova';
const purposes=['ask','rewrite','translate','suggest','summarize','actions','poll','event','image','transcribe'] as const;
function capabilities(){const configured=!!process.env.BCHAT_NOVA_URL;return {configured,purposes:configured?(process.env.BCHAT_NOVA_CAPABILITIES??'ask,rewrite,translate,suggest,summarize,actions,poll,event').split(',').filter(p=>purposes.includes(p as any)):[],context:'explicit',actions:'approval-required',temporary:true};}
export async function bchatNovaRoutes(app:FastifyInstance){
 app.get(base,async req=>{await requireSocialAuth(req);return capabilities();});
 app.post(base+'/assist',{bodyLimit:1024*1024,config:{rateLimit:{max:15,timeWindow:'10 minutes'}}},async req=>{
  const {userId}=await requireSocialAuth(req);const p=z.object({purpose:z.enum(purposes),prompt:z.string().trim().min(1).max(4000),conversationId:z.string().min(5).max(100).optional(),messageIds:z.array(z.string().min(5).max(100)).max(50).default([]),shareContext:z.boolean().default(false),assetId:z.string().max(100).optional(),language:z.string().max(60).optional()}).strict().parse(req.body);
  const caps=capabilities();if(!caps.configured||!caps.purposes.includes(p.purpose))throw bad('Connect a Nova service with this capability before using it',503);
  const context:{id:string;body:string;sender:string;createdAt:string}[]=[];
  if(p.messageIds.length){if(!p.shareContext||!p.conversationId)throw bad('Choose and approve the messages shared with Nova',403);if((await info(p.conversationId))?.advancedPrivacy)throw bad('Advanced chat privacy prevents sharing context with Nova',403);const own=await state(userId);for(const id of p.messageIds){const {message,data}=await messageAccess(p.conversationId,id,userId);const prefs=own.chats[p.conversationId]??{};if(message.deletedAt||data.viewOnce||prefs.hiddenMessages?.includes(id)||prefs.clearedBefore&&message.createdAt.toISOString()<=prefs.clearedBefore)continue;context.push({id,body:message.body,sender:message.senderUserId===userId?'you':'participant',createdAt:message.createdAt.toISOString()});}}
  let attachment:{mimeType:string;data:string}|undefined;
  if(p.assetId){const asset=await ownedReadyAsset(userId,p.assetId);if(!/^bcfile_/.test(asset.id)||Number(asset.byteSize)>20*1024**2)throw bad('Nova media input is limited to local uploads up to 20 MB',413);if(p.purpose==='transcribe'&&!asset.contentType.startsWith('audio/'))throw bad('Choose an audio file for transcription');if(p.purpose==='image'&&!asset.contentType.startsWith('image/'))throw bad('Choose an image for editing');attachment={mimeType:asset.contentType,data:(await readFile(resolve(process.env.BCHAT_UPLOAD_DIR??'data/bchat-uploads',asset.id))).toString('base64')};}
  let url:URL;try{url=new URL(process.env.BCHAT_NOVA_URL!);}catch{throw bad('The Nova service URL is invalid',503);}if(url.protocol!=='https:'&&!(url.protocol==='http:'&&['localhost','127.0.0.1','::1'].includes(url.hostname)))throw bad('The Nova adapter requires HTTPS',503);
  let response:Response;try{response=await fetch(url,{method:'POST',redirect:'error',headers:{'content-type':'application/json',...(process.env.BCHAT_NOVA_TOKEN?{authorization:'Bearer '+process.env.BCHAT_NOVA_TOKEN}: {})},body:JSON.stringify({version:1,requestId:crypto.randomUUID(),purpose:p.purpose,prompt:p.prompt,language:p.language,context,attachment,policy:{persistConversation:false,executeActions:false}}),signal:AbortSignal.timeout(p.purpose==='image'?90_000:30_000)});}catch{throw bad('Nova did not respond. Your message has not been sent.',502);}
  if(!response.ok)throw bad('Nova could not complete this request ('+response.status+')',502);const length=Number(response.headers.get('content-length'));if(length>16*1024**2)throw bad('Nova response is too large',502);const reader=response.body?.getReader();if(!reader)throw bad('Nova returned an empty response',502);let size=0;const chunks:Uint8Array[]=[];for(;;){const r=await reader.read();if(r.done)break;size+=r.value.length;if(size>16*1024**2){await reader.cancel();throw bad('Nova response is too large',502);}chunks.push(r.value);}let output:any;try{output=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw bad('Nova returned an invalid response',502);}
  const text=z.string().max(16000).optional().parse(output.text);let proposal:unknown=null;
  if(p.purpose==='poll'&&output.poll)proposal={type:'poll',value:pollSchema.parse(output.poll),requiresApproval:true};
  if(p.purpose==='event'&&output.event)proposal={type:'event',value:eventSchema.parse(output.event),requiresApproval:true};
  const actions=z.array(z.object({title:z.string().max(200),description:z.string().max(1000)}).strict()).max(20).optional().parse(output.actions);
  let image:null|{id:string;url:string;name:string;contentType:string;byteSize:number}=null;
  if(p.purpose==='image'&&output.image){const im=z.object({mimeType:z.enum(['image/png','image/jpeg','image/webp']),base64:z.string().max(12*1024**2)}).strict().parse(output.image);const bytes=Buffer.from(im.base64,'base64');if(!bytes.length||bytes.length>8*1024**2)throw bad('Nova returned an unsupported image size',502);const valid=im.mimeType==='image/png'?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):im.mimeType==='image/jpeg'?bytes[0]===255&&bytes[1]===216:bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP';if(!valid)throw bad('Nova returned invalid image data',502);
   const name='Nova-'+Date.now()+'.'+(im.mimeType==='image/jpeg'?'jpg':im.mimeType.split('/')[1]);const id=await reserveLocalFile(userId,{name,contentType:im.mimeType,byteSize:bytes.length});const root=resolve(process.env.BCHAT_UPLOAD_DIR??'data/bchat-uploads');await mkdir(root,{recursive:true,mode:0o700});try{await writeFile(resolve(root,id),bytes,{flag:'wx',mode:0o600});await db.bChatRecord.update({where:{id},data:{data:{name,contentType:im.mimeType,byteSize:bytes.length,status:'READY',sha256:createHash('sha256').update(bytes).digest('hex')},version:{increment:1}}});}catch(e){await unlink(resolve(root,id)).catch(()=>{});await db.bChatRecord.deleteMany({where:{id,ownerUserId:userId}});throw e;}image={id,name,contentType:im.mimeType,byteSize:bytes.length,url:mediaUrl(await readyAsset(id))};
  }
  return {text,proposal,actions:actions?.map(a=>({...a,requiresApproval:true})),image,contextMessages:context.length,temporary:true,executed:false};
 });
}
