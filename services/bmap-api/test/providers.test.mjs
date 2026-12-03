import test from 'node:test';
import assert from 'node:assert/strict';
import { createProviders, boundedJson, providerCapabilities, decodePolyline } from '../src/providers.mjs';
const encoded = coordinates => { let previous=[0,0],out=''; for (const coordinate of coordinates) { const values=[Math.round(coordinate[1]*1e6),Math.round(coordinate[0]*1e6)]; for(let i=0;i<2;i++){let n=values[i]-previous[i];previous[i]=values[i];n=n<0?~(n<<1):n<<1;while(n>=32){out+=String.fromCharCode((32|(n&31))+63);n>>=5;}out+=String.fromCharCode(n+63);} } return out; };

test('routing uses configured graph geometry with real totals and validated maneuvers', async () => {
  const coordinates=[[7.03,4.81],[7.04,4.815],[7.05,4.82]]; let request;
  const provider=createProviders({ env:{BMAP_VALHALLA_URL:'http://127.0.0.1:9999/',BMAP_ROUTING_GRAPH_VERSION:'test-road-graph',BMAP_ROUTING_ATTRIBUTION:'Isolated routing fixture'}, fetchImpl:async(url,options)=>{request={url:String(url),body:JSON.parse(options.body)};return Response.json({trip:{legs:[{shape:encoded(coordinates),summary:{length:2.2,time:300},maneuvers:[{instruction:'Turn left at Test Road',length:2.2,time:300,begin_shape_index:0,end_shape_index:2,type:1}]}]}});} });
  const result=await provider.route({origin:{lat:4.81,lng:7.03},destination:{place_id:'plc_test_only'},mode:'walk',avoid:['tolls'],alternatives:true},()=>({lat:4.82,lon:7.05}));
  assert.equal(request.url,'http://127.0.0.1:9999/route');assert.equal(request.body.costing,'pedestrian');assert.equal(request.body.costing_options.pedestrian.use_tolls,0);assert.deepEqual(result.routes[0].geometry.coordinates,coordinates);assert.equal(result.routes[0].distanceMeters,2200);assert.equal(result.routes[0].durationSeconds,300);assert.equal(result.routes[0].navigationAvailable,false);assert.equal(result.traffic,false);
});

test('unconfigured integrations, unsafe origins, malformed geometry and oversized bodies fail closed', async () => {
  let calls=0; const provider=createProviders({env:{},fetchImpl:async()=>{calls++;return Response.json({});}});
  await assert.rejects(provider.route({origin:{lat:0,lon:0},destination:{lat:1,lon:1}},()=>null), /Configure Valhalla/);assert.equal(calls,0);
  await assert.rejects(provider.geocode('test'), /self-hosted/);assert.equal(calls,0);
  assert.equal(providerCapabilities({BMAP_VALHALLA_URL:'http://example.com',BMAP_ROUTING_GRAPH_VERSION:'v1',BMAP_ROUTING_ATTRIBUTION:'source'}).routing,false);
  assert.throws(()=>decodePolyline('abc'), /Invalid routing geometry/);
  await assert.rejects(boundedJson(new Response('x'.repeat(100)),10), /allowed size/);
  await assert.rejects(boundedJson(new Response('{bad')), /invalid JSON/);
});

test('configured geocoder normalizes licensed records and caches explicit submits', async () => {
  let calls=0;const provider=createProviders({env:{BMAP_GEOCODE_BASE_URL:'http://127.0.0.1:9998'},fetchImpl:async()=>{calls++;return Response.json([{osm_type:'node',osm_id:123,lat:'4.81',lon:'7.03',display_name:'Fixture Library, Test Region',type:'library'}]);}});
  const first=await provider.geocode('Fixture Library');const second=await provider.geocode('Fixture Library');assert.equal(calls,1);assert.equal(second.cached,true);assert.equal(first.places[0].license,'ODbL-1.0');assert.match(first.places[0].id,/^plc_/);
  const publicProvider=createProviders({env:{BMAP_GEOCODE_BASE_URL:'https://nominatim.openstreetmap.org'},fetchImpl:async()=>{calls++;return Response.json([]);}});await assert.rejects(publicProvider.geocode('Fixture Library'),/contact email/);assert.equal(calls,1);
});
