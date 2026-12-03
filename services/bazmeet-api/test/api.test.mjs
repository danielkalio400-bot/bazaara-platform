import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync,rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MeetingStore } from "../src/store.mjs";
import { createServer } from "../src/server.mjs";
test("HTTP rejects missing/forged internal identity, keeps media unavailable and owner scopes",async t=>{
 const dir=mkdtempSync(join(tmpdir(),"bmeet-http-"));const server=createServer({store:new MeetingStore(join(dir,"db.sqlite")),env:{PRODUCT_INTERNAL_SECRET:"test-actual-secret",BMEET_SFU_ORIGIN:"https://sfu.example.test"}});
 await new Promise(r=>server.listen(0,"127.0.0.1",r));t.after(async()=>{await new Promise(r=>server.close(r));rmSync(dir,{recursive:true,force:true});});
 const origin="http://127.0.0.1:"+server.address().port;
 const request=(path,method="GET",payload,who="alice",secret="test-actual-secret")=>fetch(origin+path,{method,headers:{"content-type":"application/json","x-bazaara-user":who,"x-bazaara-internal":secret},body:payload?JSON.stringify(payload):undefined});
 const health=await(await fetch(origin+"/health/ready")).json();assert.equal(health.storage,"sqlite");assert.equal(health.sfuConfigured,true);assert.equal(health.liveConferencing,false);
 assert.equal((await request("/api/v1/meetings","GET",null,"alice","fake")).status,401);assert.equal((await request("/api/v1/meetings","GET",null,"local-dev")).status,401);
 const created=await request("/api/v1/meetings","POST",{title:"Actual meeting"});assert.equal(created.status,201);const {meeting}=await created.json();
 assert.equal((await request("/api/v1/meetings/"+meeting.code)).status,403);assert.equal((await request("/api/v1/meetings/"+meeting.code+"/join","POST",{displayName:"Alice"})).status,200);
 assert.equal((await request("/api/v1/meetings/"+meeting.code+"/actions","POST",{action:"end"}, "outsider")).status,403);
 assert.equal((await request("/api/v1/meetings/"+meeting.code+"/actions","POST",{action:"recording"})).status,503);
 assert.equal((await request("/api/v1/meetings/"+meeting.code+"/join")).status,405);
 assert.equal((await request("/api/v1/meetings/"+meeting.code+"/preview","POST",{})).status,405);
 for(const invalid of ['null','[]','false','{bad json']){
  const response=await fetch(origin+"/api/v1/meetings",{method:'POST',headers:{'content-type':'application/json','x-bazaara-user':'alice','x-bazaara-internal':'test-actual-secret'},body:invalid});
  assert.equal(response.status,400);
 }
 const oversized=await request('/api/v1/meetings','POST',{title:'x'.repeat(66000)});assert.equal(oversized.status,413);
 const wrongType=await fetch(origin+'/api/v1/meetings',{method:'POST',headers:{'content-type':'text/plain','x-bazaara-user':'alice','x-bazaara-internal':'test-actual-secret'},body:'{}'});assert.equal(wrongType.status,415);
});

test('placeholder internal secrets cannot authorize requests and readiness reports the missing gateway',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'bmeet-unconfigured-'));
 const server=createServer({store:new MeetingStore(join(dir,'db.sqlite')),env:{PRODUCT_INTERNAL_SECRET:'REPLACE_WITH_RANDOM_SECRET'}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(async()=>{await new Promise(resolve=>server.close(resolve));rmSync(dir,{recursive:true,force:true});});
 const origin='http://127.0.0.1:'+server.address().port;
 const live=await fetch(origin+'/health/live'),ready=await fetch(origin+'/health/ready');
 assert.equal(live.status,200);assert.equal(ready.status,503);
 assert.equal((await ready.json()).trustedGatewayConfigured,false);
 const request=await fetch(origin+'/api/v1/meetings',{headers:{'x-bazaara-internal':'REPLACE_WITH_RANDOM_SECRET','x-bazaara-user':'host'}});
 assert.equal(request.status,503);
});
