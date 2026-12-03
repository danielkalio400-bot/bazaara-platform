import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { searchPublicCatalog, searchPublicNews, searchPublicEcosystem, federationStatus } from '../src/federation.mjs';
import { searchGateway, searchOverview } from '../src/gateway.mjs';
import { parseSearch, SearchError } from '../src/search.mjs';
import { ownedStatus } from '../src/owned.mjs';
import { createSearchServer } from '../src/server.mjs';
const params={q:'camera',category:'all',source:'auto',page:1,safe:'moderate',country:'ALL',language:'auto'};
const config={enabled:true,catalogApi:'http://127.0.0.1:4000',shoppingWeb:'http://localhost:3003',newsWeb:'http://localhost:3040'};
const json=body=>new Response(JSON.stringify(body),{headers:{'content-type':'application/json'}});

test('public federation requires explicit enablement and never touches private product alpha APIs',async()=>{
  let calls=0;
  const result=await searchPublicEcosystem(params,{...config,enabled:false,fetchImpl:async()=>{calls++;throw Error();}});
  assert.equal(calls,0);assert.equal(result.available,false);
  assert.equal(federationStatus({...config}).available,null);
  assert.equal(federationStatus({...config}).privateServices,'excluded');
});
test('public catalog uses non-logging public contract without browser cookies or identity headers',async()=>{
  const result=await searchPublicCatalog(params,{config,fetchImpl:async(target,options)=>{
    const url=new URL(target);assert.equal(url.pathname,'/v1/shopping/products');assert.equal(url.searchParams.get('q'),'camera');assert.equal(url.searchParams.get('vertical'),'SHOPPING');
    assert.deepEqual(options.headers,{Accept:'application/json'});
    return json({products:[{slug:'camera',title:'Camera',shortDescription:'A listed camera',currency:'JPY',priceMinor:1234,seller:{name:'Actual merchant'},stock:'IN_STOCK'}, {slug:'../private',title:'Unsafe'}, {slug:'private',title:'Private',visibility:'private'}],pagination:{total:1}});
  }});
  assert.equal(result.results.length,1);assert.equal(result.results[0].url,'http://localhost:3003/products/camera');
  assert.equal(result.results[0].richMetadata.product.offers[0].price,'1234');assert.equal(result.results[0].richMetadata.product.offers[0].live,false);
  assert.equal(result.results[0].provenance.kind,'public-ecosystem');
});
test('news query is filtered locally and never transmitted to publisher headline route',async()=>{
  const result=await searchPublicNews(params,{config,fetchImpl:async target=>{
    const url=new URL(target);assert.equal(url.pathname,'/api/headlines');assert.equal(url.searchParams.has('q'),false);
    return json({articles:[{title:'New camera',description:'Release',url:'https://publisher.example/news',source:'Publisher',publishedAt:'2026-10-08T00:00:00Z'},{title:'Other news',url:'https://publisher.example/other'},{title:'Camera private',url:'https://publisher.example/private',scope:'owner'},{title:'Camera localhost',url:'http://127.0.0.1/private'}],partial:true});
  }});
  assert.equal(result.results.length,1);assert.equal(result.sourceStatus.queryTransmitted,false);assert.equal(result.sourceStatus.partial,true);
  assert.equal(result.results[0].provenance.attribution,'Publisher');
});
test('public federation reports partial dependency failures and excludes unsupported safety/refinements',async()=>{
  const result=await searchPublicEcosystem(params,{...config,catalog:async()=>{throw new SearchError('PUBLIC_SOURCE_TIMEOUT','Timeout',503);},news:async()=>({results:[{url:'https://publisher.example',title:'Camera'}],hasMore:false,notices:[],sourceStatus:{available:true}})});
  assert.equal(result.available,true);assert.equal(result.sourceStatus.catalog.code,'PUBLIC_SOURCE_TIMEOUT');assert.equal(result.results.length,1);
  let calls=0;for(const extra of [{safe:'strict'},{site:'example.org'},{language:'fr'},{filetype:'pdf'}]){const excluded=await searchPublicEcosystem({...params,...extra},{...config,catalog:async()=>{calls++;return {};},news:async()=>{calls++;return {};}});assert.equal(excluded.available,false);}assert.equal(calls,0);
});
test('source validation accepts full ISO regions and rejects duplicates/spoofed sources',()=>{
  const parse=query=>parseSearch(new URL('http://localhost/v1/search?q=camera&'+query));
  assert.equal(parse('country=FR&source=owned').source,'owned');assert.equal(parse('country=JP').country,'JP');
  for(const value of ['country=ZZ','source=owned&source=external','source=owner-123'])assert.throws(()=>parse(value),SearchError);
});
test('explicit source choices isolate network calls and personal scope fails before all calls',async()=>{
  let ownedCalls=0,externalCalls=0,ecoCalls=0;
  const options={owned:async()=>{ownedCalls++;return {results:[],hasMore:false};},external:async()=>{externalCalls++;return {results:[],hasMore:false};},ecosystem:async()=>{ecoCalls++;return {results:[],hasMore:false,available:true,notices:[],sourceStatus:{}};},externalKey:'test-only',fallbackEnabled:true};
  await searchGateway({...params,source:'owned'},options);assert.deepEqual([ownedCalls,externalCalls,ecoCalls],[1,0,0]);
  await searchGateway({...params,source:'external'},options);assert.deepEqual([ownedCalls,externalCalls,ecoCalls],[1,1,0]);
  await searchGateway({...params,source:'ecosystem'},options);assert.deepEqual([ownedCalls,externalCalls,ecoCalls],[1,1,1]);
  const privateResult=await searchGateway({...params,source:'personal'},options);assert.equal(privateResult.available,false);assert.deepEqual([ownedCalls,externalCalls,ecoCalls],[1,1,1]);
  const disabled=await searchGateway({...params,source:'external'},{...options,fallbackEnabled:false});assert.equal(disabled.available,false);assert.equal(externalCalls,1);
});
test('auto preserves licensed result provenance and deduplicates actual public ecosystem matches',async()=>{
  const result=await searchGateway(params,{owned:async()=>({results:[],modules:{quickAnswer:null}}),external:async()=>({results:[{url:'https://example.org/a',source:'brave'}],privacy:{providerReceivesQuery:true}}),externalKey:'test-only',fallbackEnabled:true,ecosystem:async()=>({results:[{url:'https://example.org/a',source:'public'},{url:'https://example.org/b',source:'public'}],hasMore:false,available:true,notices:[],sourceStatus:{news:{available:true}}})});
  assert.equal(result.results.length,2);assert.equal(result.results[0].source,'brave');assert.equal(result.sourceStatus.fallbackUsed,true);assert.equal(result.privacy.providerReceivesQuery,true);
});
test('engine-classified private intent is checked before public ecosystem or licensed forwarding',async()=>{
  let calls=0;
  const result=await searchGateway(params,{owned:async()=>({results:[],queryAnalysis:{intent:'private'}}),ecosystem:async()=>{calls++;return {};},external:async()=>{calls++;return {};},externalKey:'test',fallbackEnabled:true});
  assert.equal(result.available,false);assert.equal(calls,0);
});
test('overview uses only the selected source scope; personal never retrieves or generates',async()=>{
  let retrieveCalls=0,searchCalls=0,generateCalls=0;
  const options={retrieve:async()=>{retrieveCalls++;return [];},search:async p=>{searchCalls++;assert.equal(p.source,'external');return {results:[{url:'https://publisher.example/a',title:'Camera',snippet:'Actual source',source:'brave'}]};},generate:async()=>{generateCalls++;return null;}};
  const result=await searchOverview({...params,source:'external'},options);assert.equal(result.sources[0].source,'brave');assert.deepEqual([retrieveCalls,searchCalls,generateCalls],[0,1,1]);
  await searchOverview({...params,source:'personal'},options);assert.deepEqual([retrieveCalls,searchCalls,generateCalls],[0,1,1]);
});
test('public status excludes aggregate private document/image inventories',async()=>{
  const status=await ownedStatus({fetchImpl:async()=>json({indexedDocuments:300,indexedImages:200,publicIndexableDocuments:2,publicImages:1})});
  assert.equal(status.coverage.publicDocuments,2);assert.equal(status.indexedImages,1);assert.equal(JSON.stringify(status).includes('300'),false);
  const unknown=await ownedStatus({fetchImpl:async()=>json({indexedDocuments:300})});assert.equal(unknown.indexedDocuments,null);
});
test('HTTP suggestions are suppressed for personal/external/incognito and private intent',async t=>{
  let calls=0;const server=createSearchServer({suggest:async()=>{calls++;return {suggestions:[]};},rateLimit:()=>true});server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>server.close());
  const base=`http://127.0.0.1:${server.address().port}`;
  for(const query of ['q=camera&source=personal','q=camera&source=external','q=camera&incognito=1','q=my+private+files']){const response=await fetch(`${base}/v1/suggest?${query}`);assert.equal(response.status,200);assert.equal((await response.json()).available,false);}
  assert.equal(calls,0);await fetch(`${base}/v1/suggest?q=camera&source=owned`);assert.equal(calls,1);
});
test('private mode excludes catalog API access logs while recent-headline filtering remains local',async()=>{
  let catalogCalls=0,newsCalls=0;
  const result=await searchPublicEcosystem({...params,incognito:true},{...config,catalog:async()=>{catalogCalls++;return {};},news:async()=>{newsCalls++;return {results:[],hasMore:false,notices:[],sourceStatus:{available:true}};}});
  assert.equal(catalogCalls,0);assert.equal(newsCalls,1);assert.equal(result.sourceStatus.catalog.code,'PRIVATE_MODE_SOURCE_EXCLUDED');assert.equal(result.privacy.queryStoredByBazaara,false);
});
