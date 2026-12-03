import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from '../src/server.mjs';
import {list} from '../src/store.mjs';

test('BazLens internal boundary requires a verified subject and isolates scan owners',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'bazlens-security-')),previous=process.env.DATA_DIR;process.env.DATA_DIR=directory;
 const server=createServer({env:{PRODUCT_INTERNAL_SECRET:'isolated-fixture-secret'}});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
 t.after(async()=>{await new Promise(resolve=>server.close(resolve));await rm(directory,{recursive:true,force:true});if(previous===undefined)delete process.env.DATA_DIR;else process.env.DATA_DIR=previous;});
 const request=(path='/api/v1/items',options={})=>fetch(base+path,options),headers={'x-bazaara-internal':'isolated-fixture-secret'};
 assert.equal((await (await request('/health/live')).json()).release,'unified-2026');assert.equal((await (await request('/health/ready')).json()).release,'unified-2026');
 assert.equal((await request()).status,401);
 for(const value of [null,'local-dev','../victim','alice/../victim','alice victim','alice,victim','a'.repeat(97)]){
  const response=await request('/api/v1/items',{headers:value===null?headers:{...headers,'x-bazaara-user':value}});assert.equal(response.status,401);
 }
 assert.deepEqual(await readdir(directory),[]);
 await assert.rejects(list('../victim'),{status:401});
 const ownerHeaders={...headers,'x-bazaara-user':'fixture-owner','content-type':'application/json'};
 let response=await request('/api/v1/items',{method:'POST',headers:ownerHeaders,body:JSON.stringify({title:'Owner note',body:'Image metadata only.'})});assert.equal(response.status,201);const {item}=await response.json();
 assert.equal((await (await request('/api/v1/items',{headers:ownerHeaders})).json()).items.length,1);
 const other={...headers,'x-bazaara-user':'fixture-other'};assert.deepEqual((await (await request('/api/v1/items',{headers:other})).json()).items,[]);
 response=await request('/api/v1/items/'+item.id,{method:'DELETE',headers:other});assert.equal(response.status,404);assert.equal((await response.json()).ok,false);
 assert.equal((await request('/api/v1/items/'+item.id,{method:'DELETE',headers:ownerHeaders})).status,200);
 const simultaneous=await Promise.all(Array.from({length:12},(_,index)=>request('/api/v1/items',{method:'POST',headers:ownerHeaders,body:JSON.stringify({title:'Concurrent note '+index,body:'Persist every accepted save.'})})));
 assert.ok(simultaneous.every(response=>response.status===201));assert.equal((await (await request('/api/v1/items',{headers:ownerHeaders})).json()).items.length,12);
 assert.equal((await request('/api/v1/items',{method:'POST',headers:ownerHeaders,body:'{"title":"'+'x'.repeat(33000)+'"}'})).status,413);
 assert.equal((await request('/api/v1/items',{method:'POST',headers:ownerHeaders,body:'[]'})).status,400);
 assert.equal((await request('/api/v1/items',{method:'POST',headers:ownerHeaders,body:JSON.stringify({title:'a'.repeat(121),body:''})})).status,400);
 assert.equal((await request('/api/v1/items',{method:'POST',headers:{...headers,'x-bazaara-user':'fixture-owner','content-type':'text/plain'},body:'{}'})).status,415);
});
