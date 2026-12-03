import {connection} from '../../../../packages/platform-sync/src/client.mjs';
'use client';
import {api,BASE,API_BASE,upload,automationPolicy} from "./client";
import {deviceGet,devicePut,deviceDelete,deviceList,deviceChange,deviceEvent,setActiveAccount,activeAccount} from "./device-store";
import type {Message} from "../../../../packages/bchat-core/src/index";
export type Operation={id:string;userId:string;conversationId:string;createdAt:string;input:Record<string,any>;file?:File;status:'queued'|'uploading'|'sending'|'failed';progress:number;attempts:number;nextAttemptAt:number;error?:string;assetId?:string};
const key=(u:string,id:string)=>'outbox:'+u+':'+id;
const controllers=new Map<string,AbortController>();
let running=false;const paused=new Set<string>();
export async function operations(u:string){return (await deviceList<Operation>('outbox:'+u+':')).map(r=>r.value).sort((a,b)=>a.createdAt.localeCompare(b.createdAt));}
export async function enqueueMessage(u:string,cid:string,input:Record<string,unknown>,file?:File){
 const id=String(input.clientNonce??crypto.randomUUID());const k=key(u,id);if(await deviceGet(k))return id;
 const op:Operation={id,userId:u,conversationId:cid,createdAt:new Date().toISOString(),input:{...input,clientNonce:id},file,status:'queued',progress:0,attempts:0,nextAttemptAt:0};await devicePut(k,op);deviceEvent();void drain(u);return id;
}
export async function retryOperation(u:string,id:string){await deviceChange<Operation>(key(u,id),o=>({...o,status:'queued',error:undefined,nextAttemptAt:0}));deviceEvent();void drain(u);}
export async function cancelOperation(u:string,id:string){const op=await deviceGet<Operation>(key(u,id));if(op?.status==='sending')throw Error('This message is being submitted. Wait for its delivery result.');controllers.get(id)?.abort();await deviceDelete(key(u,id));deviceEvent();}
export function optimistic(op:Operation):Message{return {id:'queued-'+op.id,conversationId:op.conversationId,senderUserId:op.userId,body:op.input.body??'',queuedAttachment:op.file?{name:op.file.name,contentType:op.file.type,byteSize:op.file.size}:undefined,createdAt:op.createdAt,meta:{...op.input.poll?{poll:{...op.input.poll,votes:{},options:op.input.poll.options.map((label:string,i:number)=>({id:String(i),label}))}}:{},...op.input.event?{event:{...op.input.event,responses:{}}}:{},...op.input.contact?{contact:op.input.contact}:{}},delivery:op.status==='failed'?'failed':op.status==='sending'?'sending':'queued',deliveryError:op.error};}
export async function drain(u:string){
 if(running||paused.has(u)||!navigator.onLine||activeAccount()!==u)return;running=true;
 const work=async()=>{for(const op of await operations(u)){
  if(paused.has(u)||activeAccount()!==u||!navigator.onLine)break;if(op.status==='failed'||op.nextAttemptAt>Date.now())continue;
  const controller=new AbortController();controllers.set(op.id,controller);const k=key(u,op.id);
  try{
   if(op.file&&!op.assetId){await deviceChange<Operation>(k,x=>({...x,status:'uploading'}));deviceEvent();const assetId=await upload(op.file,n=>{void deviceChange<Operation>(k,x=>({...x,progress:n})).then(deviceEvent);},u,controller.signal);if(!await deviceGet(k))continue;op.assetId=assetId;await deviceChange<Operation>(k,x=>({...x,assetId,progress:100}));}
   if(activeAccount()!==u||!await deviceGet(k))break;await deviceChange<Operation>(k,x=>({...x,status:'sending'}));deviceEvent();
   const result=await api.post<{message:Message}>(BASE+'/conversations/'+op.conversationId+'/messages',{...op.input,...op.assetId?{assetId:op.assetId}:{}},{headers:{'X-BChat-Account':u},signal:controller.signal,maxRetries:0});
   window.dispatchEvent(new CustomEvent('bchat:message-delivered',{detail:result.message}));await deviceDelete(k);window.dispatchEvent(new CustomEvent('bchat:delivered',{detail:result.message}));deviceEvent();
  }catch(e){if(!await deviceGet(k))continue;const status=Number((e as {status?:number}).status??0);const permanent=!automationPolicy().retryUploads||status>=400&&status<500&&![408,409,429].includes(status);await deviceChange<Operation>(k,x=>({...x,status:permanent?'failed':'queued',attempts:x.attempts+1,nextAttemptAt:Date.now()+Math.min(60_000,1000*2**Math.min(x.attempts,6)),error:e instanceof Error?e.message:'Waiting for a connection'}));deviceEvent();if(!permanent)break;
  }finally{controllers.delete(op.id);}
 }};
 try{if(navigator.locks)await navigator.locks.request('bchat-outbox:'+u,{ifAvailable:true},async lock=>{if(lock)await work();});else await work();}finally{running=false;}
}
export function startDeviceSync(u:string,onChange:()=>void,onSignedOut:()=>void){
 setActiveAccount(u);let stopped=false,last='',refreshTimer:ReturnType<typeof setTimeout>|null=null;const refresh=()=>{if(stopped||refreshTimer)return;refreshTimer=setTimeout(()=>{refreshTimer=null;onChange();window.dispatchEvent(new Event('bchat:live-change'));},100);};
 const events=connection({...api.syncOptions(),onSignedOut});const unsubscribe=events.subscribe(['chat','notifications','account'],refresh);
 const wake=()=>{void drain(u);refresh();},timer=setInterval(()=>void drain(u),3000);window.addEventListener('online',wake);window.addEventListener('bchat:delivered',refresh);void drain(u);
 return()=>{stopped=true;unsubscribe();clearInterval(timer);if(refreshTimer)clearTimeout(refreshTimer);window.removeEventListener('online',wake);window.removeEventListener('bchat:delivered',refresh);if(activeAccount()===u)setActiveAccount('');for(const c of controllers.values())c.abort();};
}

export function pauseAccountOperations(u:string){paused.add(u);for(const c of controllers.values())c.abort();return()=>{paused.delete(u);void drain(u);};}
