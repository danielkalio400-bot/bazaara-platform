import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/server.mjs';
import { PlaceIndex } from '../src/place-index.mjs';
const fixture={source:'isolated-fixture',sourceId:'public-1',license:'test-only',attribution:'Not production data',name:'Testing Library',category:'library',lat:4.81,lon:7.03};
async function running(t,options={}){const server=createServer({env:{PRODUCT_INTERNAL_SECRET:'internal-test-only',BMAP_ADMIN_TOKEN:'operator-test-only'},index:new PlaceIndex(':memory:'),...options});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));return `http://127.0.0.1:${server.address().port}`;}

test('public index is empty by default and admin imports require permission and operator authentication',async t=>{
 const origin=await running(t);let response=await fetch(origin+'/health/live');assert.equal((await response.json()).release,'bmap-unified-2026');
 response=await fetch(origin+'/v1/capabilities');const capabilities=await response.json();assert.equal(capabilities.publicPlaces,0);assert.equal(capabilities.routing,false);assert.equal(capabilities.traffic,false);assert.equal(capabilities.telemetry,false);
 response=await fetch(origin+'/v1/search?q=testing');assert.deepEqual((await response.json()).places,[]);
 const request={method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({indexPermission:true,places:[fixture]})};
 response=await fetch(origin+'/v1/admin/places/import',request);assert.equal(response.status,401);
 response=await fetch(origin+'/v1/admin/places/import',{...request,headers:{...request.headers,authorization:'Bearer operator-test-only'},body:JSON.stringify({places:[fixture]})});assert.equal(response.status,400);
 response=await fetch(origin+'/v1/admin/places/import',{...request,headers:{...request.headers,authorization:'Bearer operator-test-only'}});assert.equal(response.status,201);const place=(await response.json()).places[0];
 response=await fetch(origin+'/api/v1/autocomplete?q=Test');assert.equal((await response.json()).places[0].id,place.id);
 response=await fetch(origin+'/v1/places/'+place.id);assert.equal((await response.json()).place.name,fixture.name);
 response=await fetch(origin+'/v1/search?q=a&q=b');assert.equal(response.status,400);
});

test('private saved/contribution data requires trusted account transport and remains account-scoped',async t=>{
 const index=new PlaceIndex(':memory:');const [place]=index.import([fixture]);const origin=await running(t,{index});
 let response=await fetch(origin+'/v1/saved',{headers:{'x-bazaara-user':'account-a',cookie:'bazid_sub=account-a'}});assert.equal(response.status,401);
 response=await fetch(origin+'/v1/saved',{headers:{'x-bazaara-internal':'internal-test-only'}});assert.equal(response.status,401);
 const headers={'content-type':'application/json','x-bazaara-internal':'internal-test-only','x-bazaara-user':'account-a'};
 response=await fetch(origin+'/v1/saved',{method:'POST',headers,body:JSON.stringify({placeId:place.id,label:'Test reading'})});assert.equal(response.status,201);
 response=await fetch(origin+'/v1/saved',{headers:{...headers,'x-bazaara-user':'account-b'}});assert.deepEqual((await response.json()).saved,[]);
 response=await fetch(origin+'/v1/contributions',{method:'POST',headers,body:JSON.stringify({type:'claim',placeId:place.id,detail:'Review fixture ownership evidence'})});assert.equal(response.status,201);assert.equal((await response.json()).status,'pending');assert.equal(index.get(place.id).version,1);
});

test('directions fail honestly without a configured road graph',async t=>{
 const origin=await running(t);const response=await fetch(origin+'/v1/routes',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({origin:{lat:4.81,lon:7.03},destination:{lat:4.82,lon:7.05}})});assert.equal(response.status,503);assert.equal((await response.json()).routes,undefined);
});
