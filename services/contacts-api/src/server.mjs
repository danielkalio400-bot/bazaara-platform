import {fileSync} from '../../../packages/platform-sync/src/node-file.mjs';
import http from 'node:http';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {Store, vCard} from './store.mjs';
import {verify} from './auth.mjs';
const PRODUCT='contacts',PORT=Number(process.env.PORT||'4029'),HOST=process.env.HOST||'127.0.0.1';
const SECRET_NAME='CONTACTS_INTERNAL_SECRET',ROOT_NAME='CONTACTS_DATA_ROOT';
function send(res,status,obj,type='application/json; charset=utf-8'){const raw=typeof obj==='string'?obj:JSON.stringify(obj);res.writeHead(status,{'content-type':type,'content-length':Buffer.byteLength(raw),'cache-control':'private, no-store','x-content-type-options':'nosniff'});res.end(raw);}
async function body(req){let raw='';for await(const c of req){raw+=c;if(Buffer.byteLength(raw)>1100000)throw Object.assign(new Error('Payload too large.'),{status:413});}try{const value=raw?JSON.parse(raw):{};if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Object required.');return value;}catch{throw Object.assign(new Error('Invalid JSON.'),{status:400});}}
export function createServer(options={}){
 const store=options.store||new Store(process.env[ROOT_NAME]||path.resolve(process.cwd(),'../../data/e3/'+PRODUCT));
 return http.createServer(async(req,res)=>{try{
  const u=new URL(req.url||'/', 'http://'+HOST),method=req.method||'GET';
  if(await fileSync(req,res,{root:store.root,secret:options.secret||process.env[SECRET_NAME]||'',encoding:'uri'}))return;
  if(u.pathname==='/health/live'||u.pathname==='/health/ready')return send(res,200,{ok:true,service:PRODUCT+'-api',release:'unified-2026',storage:'owner-scoped-file',externalSyncConfigured:false});
  if(!u.pathname.startsWith('/v1/'))return send(res,404,{message:'Not found.'});
  const user=verify(options.secret||process.env[SECRET_NAME]||'',req.headers['x-bazaara-identity'],method,u.pathname);
  if(u.pathname==='/v1/items'){
   if(method==='GET')return send(res,200,{items:await store.list(user,u.searchParams.get('trash')==='true')});
   if(method==='POST')return send(res,201,{item:await store.create(user,await body(req))});
   if(method==='PUT')return send(res,200,{item:await store.update(user,await body(req))});
   if(method==='DELETE'){const id=u.searchParams.get('id');if(!id)throw Object.assign(new Error('id is required.'),{status:400});await store.remove(user,id);return send(res,200,{ok:true});}
  }
  if(u.pathname==='/v1/actions'&&method==='POST')return send(res,200,{result:await store.action(user,await body(req))});
  if(u.pathname==='/v1/duplicates'&&method==='GET')return send(res,200,{duplicates:await store.duplicates(user)});
  if(u.pathname==='/v1/share'&&method==='POST'){const input=await body(req);return send(res,200,{result:await store.share(user,input.id,input.fields)});}
  if(u.pathname==='/v1/export'&&method==='GET')return send(res,200,(await store.list(user)).map(x=>vCard(x)).join(''),'text/vcard; charset=utf-8');
  return send(res,404,{message:'Not found.'});
 }catch(e){return send(res,Number(e?.status)||500,{message:e?.status?e.message:'Internal service error.'});}});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)createServer().listen(PORT,HOST,()=>console.log('BAZAARA '+PRODUCT+' API http://'+HOST+':'+PORT));

