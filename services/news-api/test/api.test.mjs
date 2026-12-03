import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from '../src/server.mjs';
const secret='isolated-news-test-secret-at-least-32-characters';
process.env.PRODUCT_INTERNAL_SECRET=secret;
process.env.DATA_DIR=await mkdtemp(join(tmpdir(),'news-api-test-'));
const server=createServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;
const headers=(user='user-1')=>({'content-type':'application/json','x-bazaara-internal':secret,'x-bazaara-user':user});
test.after(async()=>{await new Promise(resolve=>server.close(resolve));await rm(process.env.DATA_DIR,{recursive:true,force:true});});
test('health reports actual release and unsupported providers; rejects unauthenticated/missing/unsafe users',async()=>{
 for(const path of ['/health/live','/health/ready']){const response=await fetch(base+path);assert.equal(response.status,200);assert.equal((await response.json()).release,'unified-2026');}
 assert.equal((await fetch(base+'/api/v1/items')).status,401);
 assert.equal((await fetch(base+'/api/v1/items',{headers:{...headers(),'x-bazaara-internal':secret+'x'}})).status,401);
 assert.equal((await fetch(base+'/api/v1/items',{headers:{'x-bazaara-internal':secret}})).status,400);
 assert.equal((await fetch(base+'/api/v1/items',{headers:headers('../another-user')})).status,400);
 assert.equal((await fetch(base+'/health/ready')).headers.get('cache-control'),'no-store');
});
test('CRUD persists source-linked text privately across service instances and isolates users',async()=>{
 let response=await fetch(base+'/api/v1/items',{method:'POST',headers:headers(),body:JSON.stringify({title:'Publisher article',body:'https://www.bbc.com/news/article'})});assert.equal(response.status,201);const item=(await response.json()).item;
 response=await fetch(base+'/api/v1/items',{headers:headers('user-2')});assert.deepEqual((await response.json()).items,[]);
 const second=createServer();await new Promise(resolve=>second.listen(0,'127.0.0.1',resolve));try{response=await fetch('http://127.0.0.1:'+second.address().port+'/api/v1/items',{headers:headers()});assert.equal((await response.json()).items[0].id,item.id);}finally{await new Promise(resolve=>second.close(resolve));}
 assert.equal((await fetch(base+'/api/v1/items/'+item.id,{method:'DELETE',headers:headers('user-2')})).status,404);
 assert.equal((await fetch(base+'/api/v1/items/'+item.id,{method:'DELETE',headers:headers()})).status,200);
 assert.equal((await fetch(base+'/api/v1/items/'+item.id,{method:'DELETE',headers:headers()})).status,404);
});
test('parallel writes do not lose records; invalid JSON and oversized UTF-8 payloads are rejected',async()=>{
 const responses=await Promise.all(Array.from({length:8},(_,i)=>fetch(base+'/api/v1/items',{method:'POST',headers:headers('concurrent'),body:JSON.stringify({title:'Article '+i,body:'Publisher URL'})})));assert.ok(responses.every(response=>response.status===201));assert.equal((await (await fetch(base+'/api/v1/items',{headers:headers('concurrent')})).json()).items.length,8);
 assert.equal((await fetch(base+'/api/v1/items',{method:'POST',headers:headers(),body:'{'})).status,400);
 assert.equal((await fetch(base+'/api/v1/items',{method:'POST',headers:headers(),body:JSON.stringify({title:'Unicode',body:'🌍'.repeat(10000)})})).status,413);
 assert.equal((await fetch(base+'/api/v1/items',{method:'POST',headers:{...headers(),'content-type':'text/plain'},body:'{}'})).status,415);
 assert.equal((await fetch(base+'/api/v1/items',{method:'POST',headers:headers(),body:JSON.stringify({title:'x'.repeat(121),body:''})})).status,400);
});
