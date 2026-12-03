import {fileSync} from '../../../packages/platform-sync/src/node-file.mjs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import http from 'node:http';
import {timingSafeEqual} from 'node:crypto';
import {list,create,remove} from './store.mjs';
const port=Number(process.env.PORT||4041);
const subject=value=>typeof value==='string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/.test(value) && value!=='local-dev';
function json(res,status,data){res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});res.end(JSON.stringify(data));}
function authenticated(value,expected){if(typeof value!=='string'||!expected)return false;const actual=Buffer.from(value),secret=Buffer.from(expected);return actual.length===secret.length && timingSafeEqual(actual,secret);}
async function body(req){
 const declared=req.headers['content-length'];if(declared && (!/^\d+$/.test(declared)||Number(declared)>32768))throw Object.assign(Error('Payload too large.'),{status:413});
 let bytes=0;const chunks=[];for await(const chunk of req){bytes+=chunk.length;if(bytes>32768)throw Object.assign(Error('Payload too large.'),{status:413});chunks.push(chunk);}
 let value;try{value=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw Object.assign(Error('Invalid JSON.'),{status:400});}
 if(!value||typeof value!=='object'||Array.isArray(value))throw Object.assign(Error('Expected an item object.'),{status:400});return value;
}
export function createServer({env=process.env}={}){
 return http.createServer(async(req,res)=>{
  try{
   const url=new URL(req.url||'/','http://localhost');if(await fileSync(req,res,{root:process.env.DATA_DIR||'.data',secret:process.env.PRODUCT_INTERNAL_SECRET||'',encoding:'safe'}))return;
   if(req.method==='GET' && url.pathname==='/health/live')return json(res,200,{ok:true,service:'bazlens-api',release:'unified-2026'});
   if(req.method==='GET' && url.pathname==='/health/ready')return json(res,200,{ok:true,service:'bazlens-api',release:'unified-2026',storage:'local-alpha'});
   if(!authenticated(req.headers['x-bazaara-internal'],env.PRODUCT_INTERNAL_SECRET||''))return json(res,401,{error:'Unauthorized.'});
   const user=req.headers['x-bazaara-user'];if(!subject(user))return json(res,401,{error:'A verified account subject is required.'});
   if(req.method==='GET' && url.pathname==='/api/v1/items')return json(res,200,{items:await list(user)});
   if(req.method==='POST' && url.pathname==='/api/v1/items'){
    if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))return json(res,415,{error:'Use application/json.'});
    return json(res,201,{item:await create(user,await body(req))});
   }
   const match=url.pathname.match(/^\/api\/v1\/items\/([a-f0-9-]{36})$/i);
   if(req.method==='DELETE' && match){const ok=await remove(user,match[1]);return json(res,ok?200:404,{ok});}
   return json(res,404,{error:'Not found.'});
  }catch(error){return json(res,Number(error?.status)||400,{error:error instanceof Error?error.message:'Request failed.'});}
 });
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href)createServer().listen(port,'127.0.0.1',()=>console.log('[BAZAARA] BazLens API listening on http://127.0.0.1:'+port));
