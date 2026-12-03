import test from 'node:test';
import assert from 'node:assert/strict';
import {fetchService,serviceOrigin} from '../../../packages/internet-ui/src/service-fetch.mjs';
const refused=()=>new TypeError('fetch failed',{cause:Object.assign(Error('refused'),{code:'ECONNREFUSED'})});
test('loopback transport retries preserve a POST public Origin and body',async()=>{
 const calls=[];const options={method:'POST',headers:{origin:'http://localhost:3079'},body:'{"points":[]}'};
 const response=await fetchService('http://127.0.0.1:3079','/api/journey',options,async(url,request)=>{calls.push(url);assert.equal(request.headers.origin,'http://localhost:3079');assert.equal(request.body,options.body);assert.equal(request.redirect,'error');if(calls.length===1)throw refused();return Response.json({ok:true});});
 assert.equal(response.status,200);assert.deepEqual(calls,['http://127.0.0.1:3079/api/journey','http://localhost:3079/api/journey']);
});
test('HTTP authorization failures are returned without trying another hostname',async()=>{
 for(const status of [401,403,429,503]){let calls=0;const response=await fetchService('http://localhost:4072','/health',{},async()=>{calls++;return new Response('',{status});});assert.equal(response.status,status);assert.equal(calls,1);}
});
test('abort, nontransport failures, HTTPS and streaming bodies are not retried',async()=>{
 for(const [base,options,error] of [['http://localhost:3079',{},Error('bad redirect')],['https://weather.example',{},refused()],['http://localhost:3079',{body:new ReadableStream()},refused()]]){let calls=0;await assert.rejects(fetchService(base,'/api/journey',options,async()=>{calls++;throw error;}));assert.equal(calls,1);}
 const abort=new AbortController();abort.abort();let called=false;await assert.rejects(fetchService('http://localhost:3079','/',{signal:abort.signal},()=>{called=true;}));assert.equal(called,false);
});
test('service origins reject credentials, cleartext remote hosts and path injection',async()=>{
 for(const value of ['http://user:secret@localhost:3079','http://remote.example','https://example.com/private','https://example.com?token=x'])assert.throws(()=>serviceOrigin(value));
 for(const route of ['//remote.example','/\\remote.example','not-absolute'])await assert.rejects(fetchService('http://localhost:3079',route,{},()=>{throw Error('must not call');}));
});
