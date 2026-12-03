import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {BookingStore} from '../src/store.mjs';
import {createBookingServer} from '../src/server.mjs';
import {emptyData} from '../../../apps/booking-web/lib/sync.mjs';
async function fixture(fn,extra={}){
  const calls=[],store=new BookingStore(':memory:');
  const service=createBookingServer({store,worker:false,fetcher:async(url,options)=>{calls.push({url,options});const owner={'session=alice':'alice','session=bob':'bob'}[options.headers.cookie];return Response.json(owner?{user:{id:owner,displayName:owner}}:{error:'expired'},{status:owner?200:401});},...extra});
  service.server.listen(0,'127.0.0.1');await once(service.server,'listening');const origin='http://127.0.0.1:'+service.server.address().port;
  const request=async(path,method='GET',body,owner='alice',headers={})=>{const r=await fetch(origin+path,{method,headers:{...(owner?{cookie:'session='+owner,'x-booking-account':owner}:{}),...(body===undefined?{}:{'content-type':'application/json'}),...(method==='GET'?{}:{origin:'http://localhost:3072'}),...headers},...(body===undefined?{}:{body:typeof body==='string'?body:JSON.stringify(body)})});return {status:r.status,data:await r.json(),headers:r.headers};};
  try{await fn({request,store,service,calls});}finally{await new Promise(resolve=>service.server.close(resolve));}
}
test('Session identity comes only from the verified BazID response',()=>fixture(async({request,calls})=>{
  assert.equal((await request('/v1/session','GET',undefined,null)).data.user,null);
  assert.equal((await request('/v1/session','GET',undefined,'expired')).data.user,null);
  const session=await request('/v1/session');assert.equal(session.data.user.id,'alice');assert.equal(session.data.capabilities.inventory,false);
  assert.equal(calls.at(-1).url,'http://127.0.0.1:4000/v1/bazid/me');assert.equal(calls.at(-1).options.redirect,'error');assert.equal(calls.at(-1).options.headers.cookie,'session=alice');
}));
test('Account storage is isolated; forged account IDs and expired sessions are rejected',()=>fixture(async({request})=>{
  const data=emptyData();data.notes=[{id:'note',title:'Alice private note',date:'2030-01-02',end:'',destination:'',detail:'',reference:'',url:'',createdAt:new Date().toISOString()}];
  assert.equal((await request('/v1/records','PUT',{revision:0,data,owner:'bob'})).status,200);
  assert.equal((await request('/v1/records','GET',undefined,'bob')).data.data.notes.length,0);
  assert.equal((await request('/v1/records','GET',undefined,'alice',{'x-booking-account':'bob'})).status,401);
  assert.equal((await request('/v1/records','GET',undefined,'expired')).status,401);
  assert.equal((await request('/v1/records')).data.data.notes[0].title,'Alice private note');
}));
test('A stale device cannot overwrite a newer revision',()=>fixture(async({request})=>{
  const data=emptyData();data.favorites=['s1'];const first=await request('/v1/records','PUT',{revision:0,data});assert.equal(first.data.revision,1);
  data.favorites=['s2'];assert.equal((await request('/v1/records','PUT',{revision:0,data})).status,409);assert.deepEqual((await request('/v1/records')).data.data.favorites,['s1']);
}));
test('Cross-site writes, invalid JSON, oversized records and query parameters are rejected',()=>fixture(async({request})=>{
  assert.equal((await request('/v1/records','PUT',{revision:0,data:emptyData()},'alice',{origin:'https://evil.example'})).status,403);
  assert.equal((await request('/v1/records','PUT','{bad')).status,400);
  assert.equal((await request('/v1/records','PUT','null')).status,400);
  assert.equal((await request('/v1/records','PUT',{revision:0,data:emptyData()},'alice',{'content-type':'text/plain'})).status,415);
  assert.equal((await request('/v1/records','PUT','x'.repeat(2_900_001))).status,413);
  assert.equal((await request('/v1/records?owner=bob')).status,400);
  assert.equal((await request('/v1/payments','POST',{})).status,404);
}));
test('Unverified authentication outages never become authenticated sessions',()=>fixture(async({request})=>{
  const session=await request('/v1/session');assert.equal(session.status,200);assert.equal(session.data.unavailable,true);assert.equal(session.data.user,null);
  assert.equal((await request('/v1/records')).status,503);
},{fetcher:async()=>{throw Error('down');}}));
test('Reminders, inbox state and subscriptions stay account owned',()=>fixture(async({request,service})=>{
  const at=Date.now()+5000;assert.equal((await request('/v1/reminders','POST',{id:'r1',title:'Check in',at})).status,201);
  assert.equal((await request('/v1/reminders','GET',undefined,'bob')).data.reminders.length,0);
  await request('/v1/reminders','DELETE',{id:'r1'},'bob');assert.equal((await request('/v1/reminders')).data.reminders.length,1);
  service.store.due(at+1);await request('/v1/notifications','PATCH',{ids:['r1']},'bob');assert.equal((await request('/v1/reminders')).data.reminders[0].read,null);
  assert.equal((await request('/v1/push','POST',{})).status,503);
  const response=await request('/v1/records');assert.match(response.headers.get('cache-control'),/no-store/);
}));
