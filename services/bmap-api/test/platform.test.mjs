import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { PlaceIndex } from '../src/place-index.mjs';
import { MapPlatform, mapLayers } from '../src/platform.mjs';
import { createServer } from '../src/server.mjs';

const record=(id,extra={})=>({source:'isolated-fixture',sourceId:id,name:id,license:'fixture-only',attribution:'Isolated test geography',lat:4,lon:7,...extra});
test('collections stay owner scoped and snapshots enforce licensing with checksums',t=>{
 const index=new PlaceIndex(':memory:');t.after(()=>index.close());
 const [publicPlace,restricted]=index.import([record('allowed',{offlineAllowed:true}),record('restricted')]);
 const platform=new MapPlatform(index),collection=platform.createCollection('alice',{title:'A trip'});
 platform.addPlace('alice',collection.id,{placeId:publicPlace.id,note:'Visit'});
 assert.deepEqual(platform.collections('bob'),[]);assert.throws(()=>platform.addPlace('bob',collection.id,{placeId:restricted.id}),/not found/);
 assert.throws(()=>platform.deleteCollection('bob',collection.id),/not found/);
 const pack=platform.offlinePack({bbox:[6,3,8,5]});assert.equal(pack.records,1);assert.equal(pack.excludedRecords,1);
 assert.equal(JSON.parse(pack.payload).places[0].id,publicPlace.id);assert.equal(pack.sha256,crypto.createHash('sha256').update(pack.payload).digest('hex'));
 assert.equal(pack.basemapTiles,false);assert.equal(pack.routingGraph,false);
});
test('developer keys are hashed, scoped, quota limited, owner revoked and replenish on a new UTC day',t=>{
 const index=new PlaceIndex(':memory:');t.after(()=>index.close());let now=Date.parse('2026-10-08T12:00:00Z');const platform=new MapPlatform(index,{now:()=>now});
 const key=platform.createKey('alice',{name:'Map reader',scopes:['places:read'],dailyQuota:2});
 assert.equal(platform.keys('alice')[0].token,undefined);assert.ok(!JSON.stringify(index.db.prepare('SELECT * FROM map_developer_keys').all()).includes(key.token));
 assert.throws(()=>platform.consume(key.token,'routes:read'),/scope/);assert.equal(platform.consume(key.token,'places:read').remaining,1);platform.consume(key.token,'places:read');assert.throws(()=>platform.consume(key.token,'places:read'),/quota/);
 now+=86400000;assert.equal(platform.consume(key.token,'places:read').remaining,1);assert.throws(()=>platform.revokeKey('bob',key.id),/not found/);platform.revokeKey('alice',key.id);assert.throws(()=>platform.consume(key.token,'places:read'),/revoked/);
});
test('layer configuration requires permission and marks stale traffic unavailable',()=>{
 const row={id:'road-status',kind:'traffic',name:'Road status',url:'https://example.invalid/{z}/{x}/{y}.png',attribution:'Licensed fixture',license:'test',provider:'fixture',permission:true,updatedAt:'2020-01-01T00:00:00Z'};
 assert.equal(mapLayers({BMAP_LAYERS_JSON:JSON.stringify([row])}).find(v=>v.id===row.id).available,false);
 assert.throws(()=>mapLayers({BMAP_LAYERS_JSON:JSON.stringify([{...row,permission:false}])}),/permission/);
 assert.throws(()=>mapLayers({BMAP_LAYERS_JSON:JSON.stringify([{...row,url:'https://secret@example.invalid/tiles'}])}),/credential/);
});
test('incomplete place delete paths cannot delete a collection; private writes require service identity',async t=>{
 const index=new PlaceIndex(':memory:'),server=createServer({index,env:{PRODUCT_INTERNAL_SECRET:'fixture-secret'}});await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 const origin=`http://127.0.0.1:${server.address().port}`,headers={'content-type':'application/json','x-bazaara-internal':'fixture-secret','x-bazaara-user':'alice'};
 const create=await fetch(origin+'/v1/collections',{method:'POST',headers,body:JSON.stringify({title:'Keep this'})});const {collection}=await create.json();assert.equal(create.status,201);
 assert.equal((await fetch(origin+'/v1/collections/'+collection.id+'/places',{method:'DELETE',headers})).status,405);
 assert.equal((await (await fetch(origin+'/v1/collections',{headers})).json()).collections.length,1);
 assert.equal((await fetch(origin+'/v1/collections',{method:'POST',headers:{'content-type':'application/json'},body:'{}'})).status,401);
});
