import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createServer} from '../src/server.mjs';

test('BazLens API health and CRUD',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'bazlens-crud-')),previous=process.env.DATA_DIR;process.env.DATA_DIR=directory;
 const server=createServer({env:{PRODUCT_INTERNAL_SECRET:'test-secret'}});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(async()=>{await new Promise(resolve=>server.close(resolve));await rm(directory,{recursive:true,force:true});if(previous===undefined)delete process.env.DATA_DIR;else process.env.DATA_DIR=previous;});
 const base='http://127.0.0.1:'+server.address().port,headers={'content-type':'application/json','x-bazaara-internal':'test-secret','x-bazaara-user':'u1'};
 assert.equal((await fetch(base+'/health/live')).status,200);
 assert.equal((await fetch(base+'/api/v1/items',{headers})).status,200);
 const created=await fetch(base+'/api/v1/items',{method:'POST',headers,body:JSON.stringify({title:'Alpha',body:'Test'})});assert.equal(created.status,201);const {item}=await created.json();assert.equal(item.title,'Alpha');
 assert.equal((await fetch(base+'/api/v1/items/'+item.id,{method:'DELETE',headers})).status,200);
});
