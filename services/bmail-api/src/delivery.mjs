import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import * as mail from './store.mjs';
const locks=new Map();
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const root=()=>path.resolve(process.env.DATA_DIR||'.data');
const file=user=>path.join(root(),encodeURIComponent(user)+'.delivery.json');
async function read(file,fallback){try{return JSON.parse(await fs.readFile(file,'utf8'));}catch(e){if(e.code==='ENOENT')return fallback;throw e;}}
async function write(file,value){await fs.mkdir(root(),{recursive:true});const tmp=file+'.'+randomUUID()+'.tmp';await fs.writeFile(tmp,JSON.stringify(value),{mode:0o600});await fs.rename(tmp,file);}
export async function locked(user,fn){const previous=locks.get(user)||Promise.resolve(),run=previous.catch(()=>{}).then(fn);locks.set(user,run);try{return await run;}finally{if(locks.get(user)===run)locks.delete(user);}}
export function transportConfig(){const value=String(process.env.BMAIL_TRANSPORT_URL||'');if(!value)return null;try{const url=new URL(value),local=['127.0.0.1','localhost','[::1]'].includes(url.hostname);if(url.username||url.password||(url.protocol!=='https:'&&!(local&&url.protocol==='http:')))return null;return {url:url.href,bearer:process.env.BMAIL_TRANSPORT_BEARER||''};}catch{return null;}}
function recipients(meta){const list=[...(meta.to||[]),...(meta.cc||[]),...(meta.bcc||[])];if(!list.length||list.some(x=>!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(x)))throw fail('Add valid To, Cc or Bcc recipients.');return list;}
export async function queueSend(user,id,{scheduledFor}={}){
 return locked(user,async()=>{if(!transportConfig())throw fail('Internet delivery is not connected. Configure a permitted BMail transport before sending.',503);const item=await mail.get(user,id);if(!item)throw fail('Message not found.',404);if(item.meta.folder!=='DRAFTS')throw fail('Only a draft can be queued for delivery.',409);recipients(item.meta);if(item.meta.attachments?.length)throw fail('Sending attachments requires a connected upload and malware-scanning transport. Metadata alone cannot be sent.',503);
 const jobs=await read(file(user),[]);if(jobs.some(j=>j.messageId===id&&['queued','delivering','retry','accepted'].includes(j.status)))throw fail('This message is already queued or accepted.',409);
 const prefs=await mail.preferences(user);let due=Date.now()+prefs.undoSendSeconds*1000;if(scheduledFor){const parsed=Date.parse(scheduledFor);if(!Number.isFinite(parsed)||parsed<Date.now())throw fail('Choose a future send time.');due=Math.max(due,parsed);}
 const job={id:randomUUID(),messageId:id,status:'queued',snapshot:structuredClone(item),nextAt:new Date(due).toISOString(),attempts:[],createdAt:new Date().toISOString()};jobs.push(job);await write(file(user),jobs);
 const queued=await mail.update(user,id,{meta:{folder:scheduledFor?'SCHEDULED':'OUTBOX',scheduledFor:scheduledFor||'',deliveryStatus:'queued',deliveryError:''}});return {item:queued,job:{id:job.id,status:job.status,nextAt:job.nextAt},undoUntil:job.nextAt};});
}
export async function cancelSend(user,id){return locked(user,async()=>{const jobs=await read(file(user),[]),job=jobs.find(j=>j.messageId===id&&['queued','retry'].includes(j.status));if(!job||job.attempts.length)throw fail('The Undo Send window ended. Delivery may already have been accepted.',409);job.status='cancelled';await write(file(user),jobs);return mail.update(user,id,{meta:{folder:'DRAFTS',scheduledFor:'',deliveryStatus:'cancelled'}});});}
export async function deliveryJobs(user){return (await read(file(user),[])).map(({snapshot,...job})=>job);}
export async function processUser(user,now=Date.now()){
 return locked(user,async()=>{const cfg=transportConfig();const jobs=await read(file(user),[]);for(const j of (cfg?jobs:[]).filter(j=>['queued','retry','delivering'].includes(j.status)&&Date.parse(j.nextAt)<=now).slice(0,20)){
  if(j.status==='delivering'&&now-(j.startedAt||0)<30000)continue;
  j.status='delivering';j.startedAt=now;await write(file(user),jobs);const m=j.snapshot.meta;let response,error='';const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
  try{response=await fetch(cfg.url,{method:'POST',headers:{'content-type':'application/json','idempotency-key':j.id,...(cfg.bearer?{authorization:'Bearer '+cfg.bearer}:{})},body:JSON.stringify({deliveryJobId:j.id,messageId:j.messageId,userId:user,from:m.from||'',to:m.to,cc:m.cc,bcc:m.bcc,subject:j.snapshot.title,body:j.snapshot.body,priority:m.priority,threadId:m.threadId,inReplyTo:m.inReplyTo,attachments:[]}),signal:controller.signal});if(!response.ok)error='Transport rejected delivery ('+response.status+').';}catch(e){error=e.name==='AbortError'?'Transport timed out.':'Transport unavailable.';}finally{clearTimeout(timer);}
  j.attempts.push({at:new Date(now).toISOString(),status:response?.status||0,error});j.status=error?(j.attempts.length>=5?'failed':'retry'):'accepted';j.nextAt=new Date(now+Math.min(3600000,30000*2**(j.attempts.length-1))).toISOString();await write(file(user),jobs);
  const existing=await mail.get(user,j.messageId);if(existing)await mail.update(user,j.messageId,{meta:{folder:j.status==='accepted'?'SENT':'OUTBOX',sentAt:j.status==='accepted'?new Date(now).toISOString():'',deliveryStatus:j.status,deliveryError:error,scheduledFor:''}});
 }const rows=await mail.list(user);for(const item of rows)if(item.meta.folder==='SNOOZED'&&Date.parse(item.meta.snoozedUntil)<=now)await mail.update(user,item.id,{meta:{folder:'INBOX',snoozedUntil:''}});
 });
}
export async function processAll(){await fs.mkdir(root(),{recursive:true});const users=new Set((await fs.readdir(root())).filter(f=>f.endsWith('.json')&&!f.endsWith('.prefs.json')).map(f=>decodeURIComponent(f.slice(0,f.endsWith('.delivery.json')?-14:-5))));for(const user of users)await processUser(user);}
export function mailMatches(item,query){const raw=String(query||'').match(/(?:[^\s"]|"[^"]*")+/g)||[],m=item.meta||{};return raw.every(part=>{const value=part.replace(/^([^:]+):"([^"]+)"$/,'$1:$2'),colon=value.indexOf(':'),key=colon>=0?value.slice(0,colon).toLowerCase():'',term=(colon>=0?value.slice(colon+1):value).replace(/^"|"$/g,'').toLowerCase();if(key==='from')return (m.from||'').toLowerCase().includes(term);if(key==='to')return [...(m.to||[]),...(m.cc||[])].some(x=>x.toLowerCase().includes(term));if(key==='subject')return item.title.toLowerCase().includes(term);if(key==='has')return term==='attachment'&&m.attachments?.length>0;if(key==='filename')return m.attachments?.some(x=>x.name.toLowerCase().includes(term));if(key==='is')return term==='unread'?!m.read:term==='starred'?m.starred:false;if(key==='label')return m.labels?.some(x=>x.toLowerCase()===term);if(key==='after'||key==='before'){const d=Date.parse(term),at=Date.parse(item.createdAt);return Number.isFinite(d)&&(key==='after'?at>=d:at<d);}return [item.title,item.body,m.from,...(m.to||[])].join(' ').toLowerCase().includes(term);});}

