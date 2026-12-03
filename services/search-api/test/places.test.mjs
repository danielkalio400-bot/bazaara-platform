import test from 'node:test';
import assert from 'node:assert/strict';
import {searchPlaces,placesStatus} from '../src/places.mjs';
import {searchGateway} from '../src/gateway.mjs';
const params={q:'Lagos',category:'places',page:1,safe:'moderate',country:'ALL'};
const response=(body,status=200)=>({ok:status===200,status,headers:{get:()=>null},json:async()=>body});
test('unconfigured places makes no network call; near-me cannot assume user location',async()=>{
  let calls=0;const fetchImpl=async()=>{calls++;return response({places:[]});};
  const noConfig=await searchPlaces(params,{origin:'',fetchImpl});assert.equal(noConfig.available,false);assert.equal(calls,0);
  const nearby=await searchPlaces({...params,q:'restaurants near me'},{origin:'http://127.0.0.1:3038',fetchImpl});assert.equal(nearby.available,false);assert.equal(calls,0);
});
test('actual BMap place data is validated, attributed and linked to exact coordinates',async()=>{
  let target;const result=await searchPlaces(params,{origin:'http://127.0.0.1:3038',fetchImpl:async url=>{target=new URL(url);return response({places:[{id:'node-1',name:'Lagos',address:'Lagos, Nigeria',lat:6.455,lon:3.384,type:'city',bbox:[3.1,6.3,3.5,6.7]},{name:'Null coordinates',address:'Invalid',lat:null,lon:null},{name:'Out of range',address:'Invalid',lat:100,lon:200}],attribution:'© OpenStreetMap contributors',cached:true});}});
  assert.equal(target.pathname,'/api/geocode');assert.equal(target.searchParams.get('q'),'Lagos');
  assert.equal(result.results.length,1);assert.equal(result.places[0].lat,6.455);assert.match(result.places[0].mapUrl,/#map=14\/6.455\/3.384$/);assert.equal(result.attribution,'© OpenStreetMap contributors');assert.equal(result.privacy.providerReceivesQuery,true);assert.equal(result.map.routing,false);assert.equal(result.results[0].provenance.kind,'external-geocoding');assert.equal(result.results[0].place.reviews,undefined);
});
test('places surfaces provider configuration, rate limits, invalid data and attribution failure',async()=>{
  await assert.rejects(searchPlaces(params,{origin:'file:///tmp/a'}),{code:'PLACES_CONFIGURATION'});
  await assert.rejects(searchPlaces(params,{origin:'http://127.0.0.1:3038',fetchImpl:async()=>response({},429)}),{code:'PLACES_RATE_LIMIT'});
  await assert.rejects(searchPlaces(params,{origin:'http://127.0.0.1:3038',fetchImpl:async()=>response({places:[]})}),{code:'PLACES_INVALID_RESPONSE'});
  const status=await placesStatus({origin:'http://127.0.0.1:3038',fetchImpl:async()=>response({configured:false})});assert.equal(status.configured,true);assert.equal(status.available,false);
  assert.equal((await placesStatus({origin:'javascript:bad'})).code,'PLACES_CONFIGURATION');
});
test('maps blends owned public places and configured BMap while explicit owned stays isolated',async()=>{
  let ownedCalls=0,placeCalls=0;const options={owned:async()=>{ownedCalls++;return {results:[]};},places:async p=>{placeCalls++;return {query:p.q,category:p.category,results:[],provider:'fixture-only'};}};const result=await searchGateway({...params,category:'maps'},options);assert.equal(result.category,'maps');assert.equal(ownedCalls,1);assert.equal(placeCalls,1);
  await searchGateway({...params,category:'maps',source:'owned'},options);assert.equal(ownedCalls,2);assert.equal(placeCalls,1);
});
