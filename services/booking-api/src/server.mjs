import {sqliteSource} from '../../../packages/platform-sync/src/node-sqlite.mjs';
import {openStream} from '../../../packages/platform-sync/src/node-stream.mjs';
import http from 'node:http';
import path from 'node:path';
import {mkdirSync,chmodSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createECDH} from 'node:crypto';
import {createTravelService,TRAVEL_ROUTES} from './travel/service.mjs';
import {BookingStore,fail,deliverPush} from './store.mjs';

function serviceOrigin(value){const u=new URL(value);if(u.username||u.password||u.pathname!=='/'||u.search||u.hash||u.protocol!=='https:'&&!(u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)))throw fail('Invalid Booking service configuration.',503);return u.origin;}
async function bytes(stream,max){let size=0;const chunks=[];for await(const chunk of stream){size+=chunk.length;if(size>max)throw fail('The request or service response exceeds the size limit.',413);chunks.push(chunk);}return Buffer.concat(chunks);}
export function createBookingServer({env=process.env,store,fetcher=fetch,clock=Date.now,sendPush,worker=true}={}){
  if(!store){const root=path.resolve(env.BOOKING_DATA_DIR||fileURLToPath(new URL('../../../.data/booking',import.meta.url)));mkdirSync(root,{recursive:true,mode:0o700});const filename=path.join(root,'booking.sqlite');store=new BookingStore(filename);chmodSync(filename,0o600);}
  const travel=createTravelService({db:store.db,env,fetcher,bookingStore:store,clock});
  const limits=new Map();let ticking=false;
  const pushConfigured=()=>{
    try{
      const pub=env.BOOKING_VAPID_PUBLIC_KEY||'',priv=env.BOOKING_VAPID_PRIVATE_KEY||'',subject=new URL(env.BOOKING_VAPID_SUBJECT);
      if(!/^[A-Za-z0-9_-]{87}$/.test(pub)||!/^[A-Za-z0-9_-]{43}$/.test(priv)||!['https:','mailto:'].includes(subject.protocol)||subject.username||subject.password)return false;
      const key=createECDH('prime256v1');key.setPrivateKey(Buffer.from(priv,'base64url'));return key.getPublicKey().toString('base64url')===pub;
    }catch{return false;}
  };
  function limit(key,max){const now=clock();for(const [k,v] of limits)if(now-v.at>=60000)limits.delete(k);let bucket=limits.get(key);if(bucket?.count>=max)throw fail('Too many Booking requests. Try again shortly.',429);if(!bucket){if(limits.size>=10000)throw fail('Booking is busy. Try again shortly.',503);bucket={at:now,count:0};limits.set(key,bucket);}bucket.count++;}
  async function identity(req){
    const cookie=req.headers.cookie;if(!cookie)return null;
    let response;try{response=await fetcher(serviceOrigin(env.PLATFORM_API_ORIGIN||'http://127.0.0.1:4000')+'/v1/bazid/me',{headers:{cookie,accept:'application/json'},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)});}catch{throw fail('BazID is unavailable. Local changes are preserved.',503);}
    if([401,403].includes(response.status))return null;
    if(!response.ok)throw fail('BazID could not verify this session.',503);
    let user;try{user=JSON.parse((await bytes(response.body,32768)).toString()).user;}catch{throw fail('BazID returned an invalid session.',502);}
    if(typeof user?.id!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(user.id))throw fail('BazID returned an invalid session.',502);
    return {id:user.id,name:typeof user.displayName==='string'?user.displayName.slice(0,120):'BazID account'};
  }
  async function tick(){
    if(ticking)return;ticking=true;
    try{
      store.due(clock());
      void travel.tick().catch(()=>{});
      if(sendPush)await deliverPush(store,sendPush,clock());
      else if(pushConfigured()){
        const {default:webpush}=await import('web-push');
        await deliverPush(store,(sub,payload)=>webpush.sendNotification(sub,payload,{TTL:3600,timeout:10000,vapidDetails:{subject:env.BOOKING_VAPID_SUBJECT,publicKey:env.BOOKING_VAPID_PUBLIC_KEY,privateKey:env.BOOKING_VAPID_PRIVATE_KEY}}),clock());
      }
    }finally{ticking=false;}
  }
  const server=http.createServer(async(req,res)=>{
    const send=(data,status=200)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'private, no-store','x-content-type-options':'nosniff'});res.end(JSON.stringify(data));};
    try{
      const url=new URL(req.url,'http://booking.invalid'),p=url.pathname,method=req.method;
      if(p==='/health'&&method==='GET')return send({ok:true,version:'0.3.1'});
      if(!p.startsWith('/v1/'))throw fail('Not found.',404);
      if(url.search&&p!=='/v1/sync/stream')throw fail('Query parameters are not supported.');
      limit('ip:'+req.socket.remoteAddress,1200);
      if(method!=='GET'&&req.headers.origin!==serviceOrigin(env.BOOKING_APP_ORIGIN||'http://localhost:3072'))throw fail('Cross-site request rejected.',403);
      if(p==='/v1/travel/capabilities'&&method==='GET')return send(travel.capabilities());
      let user;
      try{user=await identity(req);}catch(error){if(p==='/v1/session'&&method==='GET')return send({user:null,unavailable:true,message:error.message});throw error;}
      if(p==='/v1/session'&&method==='GET')return send({user,capabilities:{accountStorage:true,push:pushConfigured(),inventory:travel.capabilities().flights||travel.capabilities().stays,payments:travel.capabilities().bpay,fulfillment:travel.capabilities().flights||travel.capabilities().stays,email:false}});
      if(!user)throw fail('Sign in with BazID to connect Booking.',401);
      const owner=user.id;if(req.headers['x-booking-account']!==owner)throw fail('The signed-in account changed. Synchronize Booking before continuing.',401);
      limit('owner:'+owner,180);
      if(p==='/v1/sync/stream'&&method==='GET')return await openStream(req,res,sqliteSource(store.db),owner);
      const body=async(max=10000)=>{
        if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw fail('Use JSON for this request.',415);
        if(Number(req.headers['content-length'])>max)throw fail('This request exceeds Booking’s size limit.',413);
        try{const value=JSON.parse((await bytes(req,max)).toString());if(!value||typeof value!=='object'||Array.isArray(value))throw fail('Use a JSON object for this request.');return value;}catch(error){if(error.status)throw error;throw fail('Invalid JSON.');}
      };
      if(p.startsWith('/v1/travel/')){const op=p.slice('/v1/travel/'.length);if(!TRAVEL_ROUTES[op]?.includes(method))throw fail('Travel endpoint unavailable.',404);limit('travel:'+owner+':'+op,op==='flexible'?4:op==='search'?20:60);return send(await travel.handle(owner,op,method,method==='GET'?{}:await body(120000)));}
      if(p==='/v1/records'&&method==='GET')return send(store.snapshot(owner));
      if(p==='/v1/records'&&method==='PUT'){const d=await body(2900000);return send(store.save(owner,d.revision,d.data));}
      if(p==='/v1/reminders'&&method==='GET')return send({reminders:store.reminders(owner),enabled:store.snapshot(owner).data.preferences.notifications});
      if(p==='/v1/reminders'&&method==='POST')return send(store.addReminder(owner,await body(3000),clock()),201);
      if(p==='/v1/reminders'&&method==='DELETE')return send(store.deleteReminder(owner,(await body(1000)).id));
      if(p==='/v1/notifications'&&method==='PATCH')return send(store.markRead(owner,(await body(12000)).ids,clock()));
      if(p==='/v1/push'&&method==='GET')return send({configured:pushConfigured(),publicKey:pushConfigured()?env.BOOKING_VAPID_PUBLIC_KEY:null,subscriptions:store.db.prepare('SELECT endpoint FROM subscriptions WHERE owner=?').all(owner).map(s=>s.endpoint)});
      if(p==='/v1/push'&&method==='POST'){if(!pushConfigured())throw fail('Configure Booking’s VAPID keys before enabling browser push.',503);if(!store.snapshot(owner).data.preferences.notifications)throw fail('Planning reminders are paused.',409);return send(store.subscribe(owner,await body(5000)));}
      if(p==='/v1/push'&&method==='DELETE'){const d=await body(3000);return send(d.all===true?store.unsubscribeAll(owner):store.unsubscribe(owner,d.endpoint));}
      throw fail('Endpoint unavailable.',404);
    }catch(error){if(res.headersSent){res.destroy();return;}send({error:error.status?error.message:'Booking could not complete this request.'},error.status||500);}
  });
  const timer=worker?setInterval(()=>void tick().catch(()=>console.error('Booking reminder delivery failed; queued reminders will retry.')),15000):null;
  timer?.unref();server.requestTimeout=20000;server.headersTimeout=15000;
  server.on('close',()=>{if(timer)clearInterval(timer);sqliteSource(store.db).close();store.close();});
  return {server,store,tick};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){const {server}=createBookingServer();server.listen(Number(process.env.BOOKING_API_PORT||4072),process.env.BOOKING_API_HOST||'127.0.0.1',()=>console.log('Booking account and reminder service is ready on port '+(process.env.BOOKING_API_PORT||4072)));}
