import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from '../../bmap-api/src/server.mjs';
import { PlaceIndex } from '../../bmap-api/src/place-index.mjs';
import { searchPlaces, placesStatus } from '../src/places.mjs';

const params={q:'Testing library',category:'places',page:1,safe:'moderate',country:'ALL'};
const fixture={source:'isolated-fixture',sourceId:'library-1',license:'test-only',attribution:'Isolated fixture; not production data',sourceUrl:'https://publisher.example/library',name:'Testing library',category:'library',lat:4.81,lon:7.03,confidence:0.75,lastVerifiedAt:'2026-10-07T10:00:00Z'};
async function running(t,index=new PlaceIndex(':memory:')){
  let outboundCalls=0;
  const providers={capabilities:()=>({geocoding:false,routing:false}),geocode:async()=>{outboundCalls++;throw Error('No external call is allowed');}};
  const server=createServer({env:{},index,providers});server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(resolve=>server.close(resolve)));
  return {publicOrigin:`http://127.0.0.1:${server.address().port}`,outbound:()=>outboundCalls};
}
test('native public BMap connector reads real empty capability/search contracts without external requests',async t=>{
  const options=await running(t);const paths=[];
  const fetchImpl=async(url,init)=>{const target=new URL(url);paths.push(target.pathname);assert.deepEqual(init.headers,{Accept:'application/json'});assert.equal(target.searchParams.has('geocode'),false);assert.equal(target.searchParams.has('lat'),false);return fetch(url,init);};
  const status=await placesStatus({...options,fetchImpl});assert.equal(status.available,true);assert.equal(status.publicPlaces,0);assert.equal(status.mode,'owned-public-places');assert.equal(status.geocoding,false);
  const result=await searchPlaces(params,{...options,fetchImpl});assert.equal(result.available,true);assert.deepEqual(result.results,[]);assert.equal(result.privacy.providerReceivesQuery,false);
  assert.deepEqual(paths,['/v1/capabilities','/v1/search']);assert.equal(options.outbound(),0);
});
test('native canonical place records retain licensed provenance and actual coordinates through Search',async t=>{
  const index=new PlaceIndex(':memory:');const [record]=index.import([fixture]);const options=await running(t,index);
  const result=await searchPlaces(params,options);assert.equal(result.results.length,1);const place=result.results[0];
  assert.equal(place.place.id,record.id);assert.equal(place.place.lat,4.81);assert.equal(place.place.address,'');assert.equal(place.description,'Coordinates: 4.81, 7.03');
  assert.equal(place.provenance.kind,'public-ecosystem');assert.equal(place.provenance.sourceId,'library-1');assert.equal(place.provenance.license,'test-only');assert.equal(place.provenance.attribution,fixture.attribution);assert.equal(place.provenance.sourceUrl,fixture.sourceUrl);assert.equal(place.provenance.confidence,0.75);
  assert.equal(result.privacy.providerReceivesQuery,false);assert.equal(options.outbound(),0);
});
test('native connection takes precedence when selected and rejects unexpected/private/unattributed responses',async()=>{
  const options={publicOrigin:'http://127.0.0.1:4038',origin:'http://127.0.0.1:3038'};
  const fetchImpl=async target=>{assert.equal(new URL(target).port,'4038');return Response.json({places:[],total:0,provider:'BMap place index',release:'bmap-v16'});};
  assert.equal((await searchPlaces(params,{...options,fetchImpl})).results.length,0);
  await assert.rejects(searchPlaces(params,{...options,fetchImpl:async()=>Response.json({places:[],provider:'Unknown service'})}),{code:'PLACES_INVALID_RESPONSE'});
  const raw={places:[{...fixture,id:'plc_test_only',address:'Actual place',provenance:{source:fixture.source,sourceId:fixture.sourceId,license:fixture.license,attribution:fixture.attribution}},{...fixture,id:'plc_private_only',address:'Private',visibility:'private',provenance:{source:'Private',sourceId:'private',license:'private',attribution:'Private attribution'}}],provider:'BMap place index',release:'bmap-v16'};
  const result=await searchPlaces(params,{...options,fetchImpl:async()=>Response.json(raw)});assert.equal(result.results.length,1);assert.equal(JSON.stringify(result).includes('Private attribution'),false);
});
test('native public connector is bounded, reports missing configuration and does not guess nearby location',async()=>{
  await assert.rejects(searchPlaces(params,{publicOrigin:'https://user:password@example.org'}),{code:'PLACES_CONFIGURATION'});
  const result=await searchPlaces({...params,q:'library near me'},{publicOrigin:'http://127.0.0.1:4038',fetchImpl:async()=>{throw Error('No call');}});assert.equal(result.available,false);
  await assert.rejects(searchPlaces(params,{publicOrigin:'http://127.0.0.1:4038',fetchImpl:async()=>new Response('x'.repeat(151_000))}),{code:'PLACES_INVALID_RESPONSE'});
  const invalid=await placesStatus({publicOrigin:'http://127.0.0.1:4038',fetchImpl:async()=>Response.json({ok:true,publicPlaces:0})});assert.equal(invalid.available,false);assert.equal(invalid.code,'PLACES_INVALID_RESPONSE');
});
