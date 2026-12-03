import test from 'node:test';
import assert from 'node:assert/strict';
import {NextRequest} from 'next/server.js';
import {loadModules} from './runtime.mjs';
const runtime=await loadModules(['news-model','feed-provider','provider-bff']);
const [,,bff]=runtime.modules;
test.after(runtime.dispose);
process.env.PRODUCT_INTERNAL_SECRET='isolated-news-bff-secret-at-least-32-characters';
process.env.PRODUCT_API_ORIGIN='http://127.0.0.1:4040';
process.env.PLATFORM_API_ORIGIN='http://127.0.0.1:4000';
const request=(method='GET',headers={},body)=>new NextRequest('https://news.bazaara.example/api/items',{method,headers:{cookie:'bazid_sub=forged-user',...headers},body});
test('BFF rejects cross-site writes, credential URLs and absent sessions before forwarding',async()=>{
 const savedFetch=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;throw Error('must not reach provider');};try{
 assert.equal((await bff.providerBFF(request('POST',{'origin':'https://attacker.example','content-type':'application/json'},'{}'),'/api/v1/items')).status,403);
 assert.equal((await bff.providerBFF(request('POST',{'content-type':'application/json'},'{}'),'/api/v1/items')).status,403);
 assert.equal((await bff.providerBFF(new NextRequest('https://news.bazaara.example/api/items'),'/api/v1/items')).status,401);
 process.env.PRODUCT_API_ORIGIN='https://user:password@attacker.example';assert.equal((await bff.providerBFF(request(),'/api/v1/items')).status,503);process.env.PRODUCT_API_ORIGIN='http://127.0.0.1:4040';assert.equal(calls,0);
 assert.throws(()=>bff.serviceOrigin('http://169.254.169.254'),/Invalid/);assert.throws(()=>bff.serviceOrigin('https://service.example/redirect'),/Invalid/);
 }finally{globalThis.fetch=savedFetch;}
});
test('forged bazid_sub cookie cannot supply service identity; upstream identity/body limits fail closed',async()=>{
 const savedFetch=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;return new Response('{}',{status:401});};try{assert.equal((await bff.providerBFF(request(),'/api/v1/items')).status,401);assert.equal(calls,1);
 globalThis.fetch=async()=>new Response(JSON.stringify({user:{id:'../invalid'}}));assert.equal((await bff.providerBFF(request(),'/api/v1/items')).status,502);
 globalThis.fetch=async()=>{throw Error('identity unavailable');};assert.equal((await bff.providerBFF(request(),'/api/v1/items')).status,502);
 assert.equal((await bff.providerBFF(request('POST',{'origin':'https://news.bazaara.example','content-type':'application/json'},'x'.repeat(32769)),'/api/v1/items')).status,413);
 }finally{globalThis.fetch=savedFetch;}
});
test('verified identity is forwarded only to fixed internal origin with redirects disabled and bounded response',async()=>{
 const savedFetch=globalThis.fetch,calls=[];globalThis.fetch=async(url,options)=>{calls.push({url,options});if(calls.length===1)return new Response(JSON.stringify({user:{id:'verified-user'}}));return new Response(JSON.stringify({items:[],release:'unified-2026'}),{headers:{'content-type':'application/json'}});};try{
 const response=await bff.providerBFF(request(),'/api/v1/items');assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'private, no-store');assert.equal(calls[0].url,'http://127.0.0.1:4000/v1/bazid/me');assert.equal(calls[1].url,'http://127.0.0.1:4040/api/v1/items');assert.equal(calls[1].options.headers['x-bazaara-user'],'verified-user');assert.equal(calls[1].options.headers.cookie,undefined);assert.ok(calls.every(call=>call.options.redirect==='error'));
 calls.length=0;globalThis.fetch=async(url)=>url.endsWith('/me')?new Response(JSON.stringify({user:{id:'verified-user'}})):new Response('x'.repeat(1100001));assert.equal((await bff.providerBFF(request(),'/api/v1/items')).status,502);
 }finally{globalThis.fetch=savedFetch;}
});
