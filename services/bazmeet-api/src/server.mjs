import {sqliteSource} from '../../../packages/platform-sync/src/node-sqlite.mjs';
import {streamIdentity,openStream} from '../../../packages/platform-sync/src/node-stream.mjs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { timingSafeEqual } from 'node:crypto';
import http from 'node:http';
import { MeetingStore, failure } from './store.mjs';
const equal=(a,b)=>{if(typeof a!=='string'||!b)return false;const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);};
function json(res,status,data){res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});res.end(JSON.stringify(data));}
async function body(req){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))throw failure('Use application/json.',415);
 let size=0;const chunks=[];for await(const c of req){size+=c.length;if(size>65536)throw failure('Request is too large.',413);chunks.push(c);}
 let input;try{input=JSON.parse(Buffer.concat(chunks).toString()||'{}');}catch{throw failure('Invalid JSON.');}
 if(!input||typeof input!=='object'||Array.isArray(input))throw failure('Send a JSON object.');return input;
}
export function createServer({store=new MeetingStore(),env=process.env}={}){
 const limits=new Map();
 const server=http.createServer(async(req,res)=>{try{
  const url=new URL(req.url||'/','http://localhost');
  if(req.method==='GET'&&url.pathname==='/v1/sync/stream')return await openStream(req,res,sqliteSource(store.database),streamIdentity(req,env.PRODUCT_INTERNAL_SECRET));
  const configured=typeof env.PRODUCT_INTERNAL_SECRET==='string'&&env.PRODUCT_INTERNAL_SECRET.length>0&&env.PRODUCT_INTERNAL_SECRET!=='REPLACE_WITH_RANDOM_SECRET';
  if(['/health/live','/health/ready'].includes(url.pathname))return json(res,url.pathname==='/health/ready'&&!configured?503:200,{ok:url.pathname==='/health/live'||configured,service:'bazmeet-api',release:'bmeet-unified2026-v17',storage:'sqlite',trustedGatewayConfigured:configured,meetingState:true,liveConferencing:false,sfuConfigured:Boolean(env.BMEET_SFU_ORIGIN),turnConfigured:Boolean(env.BMEET_TURN_URL),recording:false,transcription:false,features:['random-meeting-codes','durable-waiting-room','host-roles','chat','hand-raise','reactions','consent-records']});
  if(!configured)throw failure('Configure the trusted identity gateway before using this service.',503);
  if(!equal(req.headers['x-bazaara-internal'],env.PRODUCT_INTERNAL_SECRET))throw failure('A trusted identity gateway is required.',401);
  const user=req.headers['x-bazaara-user'];if(typeof user!=='string'||!user||user.length>128||!/^[a-zA-Z0-9._:-]+$/.test(user)||user==='local-dev')throw failure('A verified account or a scoped guest identity is required.',401);
  const stamp=Date.now(),bucket=limits.get(user);if(!bucket||stamp-bucket.time>60000)limits.set(user,{time:stamp,count:1});else if(++bucket.count>120)throw failure('Too many requests. Try again shortly.',429);
  if(limits.size>10000)for(const[k,v]of limits)if(stamp-v.time>60000)limits.delete(k);
  if(url.pathname==='/api/v1/meetings'){if(req.method==='GET')return json(res,200,{meetings:store.list(user)});if(req.method==='POST')return json(res,201,{meeting:store.create(user,await body(req))});throw failure('Method not allowed.',405);}
  const match=url.pathname.match(/^\/api\/v1\/meetings\/([a-z]{3}-[a-z]{4}-[a-z]{3})(?:\/(preview|join|actions))?$/);
  if(match){const code=match[1],op=match[2];if(req.method==='GET'&&(!op||op==='preview'))return json(res,200,op==='preview'?{meeting:store.preview(code)}:store.snapshot(code,user));if(req.method==='POST'&&op==='join')return json(res,200,store.join(code,user,await body(req)));if(req.method==='POST'&&op==='actions')return json(res,200,store.action(code,user,await body(req)));throw failure('Method not allowed.',405);}
  return json(res,404,{error:'Not found.'});
 }catch(e){return json(res,Number(e?.status)||500,{error:Number(e?.status)?e.message:'Meeting service is unavailable.'});}});
 server.once('close',()=>{sqliteSource(store.database).close();store.close();});return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)createServer().listen(Number(process.env.PORT||4037),'127.0.0.1',()=>console.log('[BAZAARA] BMeet state service ready; remote media requires an SFU.'));
