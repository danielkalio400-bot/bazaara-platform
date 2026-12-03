import {fileSync} from '../../../packages/platform-sync/src/node-file.mjs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import {list,create,remove,ready} from './store.mjs';
const port=Number(process.env.PORT||4040);
function json(res,status,data){res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});res.end(JSON.stringify({...data,release:'unified-2026'}));}
function equal(a,b){const left=Buffer.from(a),right=Buffer.from(b);return left.length===right.length&&timingSafeEqual(left,right);}
async function body(req){const chunks=[];let bytes=0;for await(const chunk of req){bytes+=chunk.length;if(bytes>32768)throw Object.assign(new Error('payload too large'),{status:413});chunks.push(chunk);}if(!bytes)return {};try{const value=JSON.parse(Buffer.concat(chunks,bytes).toString('utf8'));if(!value||typeof value!=='object'||Array.isArray(value))throw Error();return value;}catch{throw Object.assign(Error('invalid JSON object'),{status:400});}}
export function createServer(){return http.createServer(async(req,res)=>{
 try{
  const u=new URL(req.url||'/','http://127.0.0.1');if(await fileSync(req,res,{root:process.env.DATA_DIR||'.data',secret:process.env.PRODUCT_INTERNAL_SECRET||'',encoding:'safe'}))return;
  if(req.method==='GET'&&u.pathname==='/health/live')return json(res,200,{ok:true,service:'news-api'});
  if(req.method==='GET'&&u.pathname==='/health/ready'){const configured=(process.env.PRODUCT_INTERNAL_SECRET||'').length>=32&&process.env.PRODUCT_INTERNAL_SECRET!=='REPLACE_WITH_RANDOM_SECRET';const storage=await ready();return json(res,configured&&storage?200:503,{ok:configured&&storage,service:'news-api',storage:storage?'local-alpha':'unavailable',configured,providers:{semanticClustering:false,novaSummaries:false,publisherPlatform:false}});}
  const secret=process.env.PRODUCT_INTERNAL_SECRET||'',presented=req.headers['x-bazaara-internal'];
  if(secret.length<32||secret==='REPLACE_WITH_RANDOM_SECRET'||typeof presented!=='string'||!equal(presented,secret))return json(res,401,{error:'unauthorized'});
  const user=req.headers['x-bazaara-user'];
  if(typeof user!=='string'||!user||user.length>96||!/^[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/.test(user)||user==='.'||user==='..')return json(res,400,{error:'valid user identity is required'});
  if(req.method==='GET'&&u.pathname==='/api/v1/items')return json(res,200,{items:await list(user)});
  if(req.method==='POST'&&u.pathname==='/api/v1/items'){if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))return json(res,415,{error:'use application/json'});return json(res,201,{item:await create(user,await body(req))});}
  const match=u.pathname.match(/^\/api\/v1\/items\/([a-f0-9-]{36})$/i);
  if(req.method==='DELETE'&&match){const removed=await remove(user,match[1]);return json(res,removed?200:404,{ok:removed});}
  return json(res,404,{error:'not found'});
 }catch(error){return json(res,Number(error?.status)||500,{error:error?.status?error.message:'request failed'});}
 });}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)createServer().listen(port,'127.0.0.1',()=>console.log('[BAZAARA] News API listening on http://127.0.0.1:'+port));
