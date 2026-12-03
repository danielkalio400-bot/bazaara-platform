import {fileSync} from '../../../packages/platform-sync/src/node-file.mjs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import http from 'node:http';
import * as mail from './store.mjs';
import {verify} from './auth.mjs';
import {locked,transportConfig,queueSend,cancelSend,deliveryJobs,processUser,processAll,mailMatches} from './delivery.mjs';
function json(res,status,data){res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff'});res.end(JSON.stringify(data));}
async function body(req){let s='';for await(const c of req){s+=c;if(Buffer.byteLength(s)>524288)throw Object.assign(new Error('Payload too large.'),{status:413});}try{const value=s?JSON.parse(s):{};if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Object required.');return value;}catch{throw Object.assign(new Error('Invalid JSON.'),{status:400});}}
function auth(req,method,path){return verify(process.env.PRODUCT_INTERNAL_SECRET||'',req.headers['x-bazaara-identity'],method,path);}
export function createServer(options={}){const server=http.createServer(async(req,res)=>{try{
 const u=new URL(req.url||'/','http://127.0.0.1'),method=req.method||'GET';if(await fileSync(req,res,{root:process.env.DATA_DIR||'.data',secret:process.env.PRODUCT_INTERNAL_SECRET||'',encoding:'safe'}))return;
 if(u.pathname==='/health/live'||u.pathname==='/health/ready')return json(res,200,{ok:true,service:'bmail-api',release:'unified-2026',storage:'owner-scoped-file',deliveryConfigured:Boolean(transportConfig()),internetMailboxProvisioned:false,mxReadinessDeclared:process.env.BMAIL_MX_READY==='true',attachmentScanningConfigured:false,features:['folders','categories','multi-label','threads','drafts','durable-delivery-jobs','retry-backoff','server-undo-send','snooze','scheduled-send','search-operators']});
 const user=auth(req,method,u.pathname);
 if(method==='GET'&&u.pathname==='/api/v1/items'){await processUser(user);const rows=await mail.list(user);return json(res,200,{items:rows.filter(x=>mailMatches(x,u.searchParams.get('q')))});}
 if(method==='POST'&&u.pathname==='/api/v1/items'){const input=await body(req);return json(res,201,{item:await locked(user,()=>mail.create(user,input))});} 
 if(method==='GET'&&u.pathname==='/api/v1/preferences')return json(res,200,{preferences:await mail.preferences(user)});
 if(method==='PUT'&&u.pathname==='/api/v1/preferences'){const input=await body(req);return json(res,200,{preferences:await locked(user,()=>mail.updatePreferences(user,input))});}
 if(method==='GET'&&u.pathname==='/api/v1/jobs')return json(res,200,{jobs:await deliveryJobs(user)});
 if(method==='GET'&&u.pathname==='/api/v1/threads'){const groups=new Map();for(const item of await mail.list(user)){const key=item.meta.threadId||item.id;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(item);}return json(res,200,{threads:[...groups].map(([id,messages])=>({id,messages,participants:[...new Set(messages.flatMap(x=>[x.meta.from,...x.meta.to,...x.meta.cc]).filter(Boolean))]}))});}
 const send=u.pathname.match(/^\/api\/v1\/items\/([^/]+)\/(send|cancel)$/);
 if(method==='POST'&&send){const id=decodeURIComponent(send[1]);return json(res,202,send[2]==='cancel'?{item:await cancelSend(user,id)}:await queueSend(user,id,await body(req)));}
 const m=u.pathname.match(/^\/api\/v1\/items\/([^/]+)$/);
 if(m){const id=decodeURIComponent(m[1]);if(method==='GET'){const item=await mail.get(user,id);return json(res,item?200:404,item?{item}:{error:'Message not found.'});}if(method==='PUT'){const input=await body(req);const item=await locked(user,async()=>{const jobs=await deliveryJobs(user);if(jobs.some(x=>x.messageId===id&&['queued','delivering','retry'].includes(x.status))&&('body' in input||'title' in input||Object.keys(input.meta||{}).some(k=>['to','cc','bcc','from','attachments','folder','threadId','inReplyTo'].includes(k))))throw Object.assign(new Error('Cancel queued delivery before changing recipients or content.'),{status:409});return mail.update(user,id,input);});return json(res,200,{item});}if(method==='DELETE'){const removed=await locked(user,async()=>{const jobs=await deliveryJobs(user);if(jobs.some(x=>x.messageId===id&&['queued','delivering','retry'].includes(x.status)))throw Object.assign(new Error('Cancel queued delivery before deleting the draft.'),{status:409});return mail.remove(user,id);});return json(res,removed?200:404,{ok:removed});}}
 return json(res,404,{error:'Not found.'});
 }catch(e){return json(res,Number(e?.status)||500,{error:e?.status?e.message:'Mail service error.'});}});
 let busy=false;const timer=options.worker===false?null:setInterval(async()=>{if(busy)return;busy=true;try{await processAll();}catch(e){console.error('BMail delivery worker:',e.message);}finally{busy=false;}},1000);timer?.unref();server.on('close',()=>{if(timer)clearInterval(timer);});return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)createServer().listen(Number(process.env.PORT||4036),'127.0.0.1',()=>console.log('[BAZAARA] BMail API http://127.0.0.1:'+(process.env.PORT||4036)));

