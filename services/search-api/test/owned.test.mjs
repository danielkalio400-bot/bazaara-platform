import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { parseSearch, SearchError, safeExternalUrl } from '../src/search.mjs';
import { searchOwned, ownedRequest, suggestOwned, retrieveOwned } from '../src/owned.mjs';
import { searchGateway, searchOverview, generateOverview, gatewayStatus } from '../src/gateway.mjs';
import { createSearchServer } from '../src/server.mjs';
const params = { q: 'public research', category: 'web', page: 1, safe: 'strict', country: 'NG', language: 'auto' };
const response = data => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => data });

test('owned first never contacts an external provider without explicit enabled fallback', async () => {
  let externalCalls = 0;
  const owned = async () => ({ results: [], provider: 'Bazaara owned index' });
  const external = async () => { externalCalls++; return { results: [{ title:'external' }] }; };
  assert.deepEqual((await searchGateway(params, { owned, external, externalKey:'key', fallbackEnabled:false })).results, []);
  assert.equal(externalCalls, 0);
  const fallback = await searchGateway(params, { owned, external, externalKey:'key', fallbackEnabled:true });
  assert.equal(fallback.sourceStatus.fallbackUsed, true);
  assert.equal(externalCalls, 1);
  const error = new SearchError('ENGINE_UNAVAILABLE','unavailable',503);
  await assert.rejects(searchGateway(params,{owned:async()=>{throw error;},external,externalKey:'',fallbackEnabled:true}), {code:'ENGINE_UNAVAILABLE'});
  assert.equal(externalCalls, 1);
});

test('public source mapping rejects private/unsafe URLs and preserves owned provenance', async () => {
  let target;
  const result = await searchOwned({...params, filetype:'pdf', after:'2025-01-01'}, { fetchImpl:async (url, init) => {
    target = new URL(url);
    assert.equal(init.headers.Cookie, undefined);
    assert.equal(init.headers.Authorization, undefined);
    return response({ results:[{id:1,title:'Public',url:'https://example.org/paper.pdf',snippet:'Research evidence',source:'bazaara_index'},{title:'Private',url:'http://127.0.0.1/invoice'}, {title:'Private source',url:'https://example.org/invoice',source:'private_content'}, {title:'Private visibility',url:'https://example.org/invoice2',visibility:'private'},{title:'Unsafe',url:'javascript:evil()'}], total:1, page:1, count:10 });
  }});
  assert.equal(target.port,'4030');
  assert.equal(target.searchParams.get('safe'),'strict');
  assert.equal(target.searchParams.has('language'),false);
  assert.equal(target.searchParams.get('logQuery'),'false');
  assert.equal(target.searchParams.get('q'),'public research filetype:pdf after:2025-01-01');
  assert.equal(result.results.length,1);
  assert.equal(result.results[0].source,'bazaara_index');
  assert.equal(result.results[0].provenance.kind,'owned-public-index');
  assert.match(result.notices.join(' '),/does not currently filter results by country/);
});

test('refinements validate dates, categories, duplicates, language and image filters', () => {
  const parse = s => parseSearch(new URL(`http://localhost/v1/search?q=research&${s}`));
  assert.equal(parse('category=all&time=week&filetype=pdf&sort=date').freshnessDays,7);
  assert.equal(parse('category=maps').category,'maps');
  assert.equal(parse('category=videos').category,'videos');
  for(const s of ['after=2025-02-31','after=2025-01-01&before=2024-01-01','sort=evil','imageSize=evil','language=x%3Bscript','site=localhost','safe=strict&safe=off']) assert.throws(()=>parse(s),SearchError);
  for(const url of ['http://localhost/a','http://192.168.1.1/a','http://[::1]/a','file:///tmp/a','https://user:pass@example.com/a']) assert.equal(safeExternalUrl(url),null);
});

test('owned suggestions and evidence are schema checked and from actual index', async () => {
  const suggestions = await suggestOwned('res',{ fetchImpl:async()=>response({suggestions:[{value:'research'}, {value:'research'}, {value:'research papers'}]}) });
  assert.equal(suggestions.suggestions.length,2);
  assert.equal(suggestions.suggestions[0].source,'index');
  const evidence = await retrieveOwned(params,{fetchImpl:async()=>response({evidence:[{url:'https://example.org',title:'Research',content:'Source content'},{url:'http://10.0.0.1',content:'Private content'}]})});
  assert.equal(evidence.length,1);
  assert.equal(evidence[0].source,'bazaara_index');
  await assert.rejects(ownedRequest('/v1/search',{fetchImpl:async()=>response({results:'not-an-array',error:'invalid'})}),{code:'ENGINE_INVALID_RESPONSE'});
});

test('overview excerpts are grounded and do not pretend generation or research', async () => {
  const retrieve = async()=>[{url:'https://example.org',title:'Evidence',publisher:'example.org',passage:'The retrieved factual text.',source:'bazaara_index'}];
  const result = await searchOverview(params,{retrieve,generate:async()=>null});
  assert.equal(result.mode,'source-excerpts');
  assert.match(result.answer,/retrieved factual text\. \[1\]/);
  assert.equal(result.sources[0].id,1);
  const research = await searchOverview(params,{retrieve,requestedMode:'research'});
  assert.equal(research.available,false);
  const empty = await searchOverview(params,{retrieve:async()=>[],search:async()=>({results:[]})});
  assert.equal(empty.available,false);
});

test('Nova generation must cite retrieved sources in every section or return excerpts', async () => {
  const sources=[{id:1,url:'https://example.org',title:'Evidence',passage:'Supported text'}];
  const generate = sections => generateOverview('research',sources,{generationUrl:'http://127.0.0.1:11434/v1/chat/completions',model:'configured-model',fetchImpl:async()=>response({choices:[{message:{content:JSON.stringify({sections})}}]})});
  assert.match((await generate([{text:'Supported text',citations:[1]}])).answer,/\[1\]/);
  await assert.rejects(generate([{text:'Missing citations',citations:[]}]),{code:'NOVA_UNGROUNDED_RESPONSE'});
  await assert.rejects(generate([{text:'Fake citation',citations:[9]}]),{code:'NOVA_UNGROUNDED_RESPONSE'});
  const fallback = await searchOverview(params,{retrieve:async()=>sources,generate:async()=>{throw new SearchError('NOVA_TIMEOUT','timeout',503);}});
  assert.equal(fallback.mode,'source-excerpts');
  assert.equal(fallback.generation.code,'NOVA_TIMEOUT');
});

test('new gateway HTTP endpoints share validation, rate limiting and request IDs',async t=>{
  const server=createSearchServer({search:async()=>({results:[]}),status:async()=>({ready:true}),suggest:async q=>({query:q,suggestions:[],available:true}),overview:async p=>({query:p.q,available:false,sources:[]}),rateLimit:()=>true});
  server.listen(0,'127.0.0.1'); await once(server,'listening'); t.after(()=>server.close());
  const base=`http://127.0.0.1:${server.address().port}`;
  assert.equal((await fetch(`${base}/v1/status`)).status,200);
  const suggest=await fetch(`${base}/v1/suggest?q=rese`); assert.equal(suggest.status,200); assert.ok((await suggest.json()).requestId);
  assert.equal((await fetch(`${base}/v1/overview?q=research`)).status,200);
  assert.equal((await fetch(`${base}/v1/suggest?q=rese&limit=999`)).status,400);
  const status=await gatewayStatus({status:async()=>{throw new Error('secret');}}); assert.equal(status.owned.available,false); assert.equal(JSON.stringify(status).includes('secret'),false);
});

test('shopping metadata exposes only publisher snapshots and validated public destinations', async () => {
  const result=await searchOwned({...params,category:'shopping'},{fetchImpl:async()=>response({results:[{title:'Device',url:'https://example.org/device',isProduct:true,crawledAt:'2026-10-07T12:00:00Z',structuredData:[{'@type':'Product',name:'Device',offers:[{price:'249.99',priceCurrency:'USD',availability:'https://schema.org/InStock',seller:{name:'Source merchant'},url:'javascript:bad()'},{price:'made-up',priceCurrency:'USD'}]}]}],total:1})});
  const offer=result.results[0].richMetadata.product.offers[0];
  assert.equal(offer.price,'249.99');
  assert.equal(offer.live,false);
  assert.equal(offer.url,'https://example.org/device');
  assert.equal(result.results[0].richMetadata.product.offers.length,1);
});

test('private-content intent never leaks to external fallback or Nova', async () => {
  const privateParams={...params,q:'my invoice from FABUELLA'};
  let calls=0;
  const result=await searchGateway(privateParams,{owned:async()=>{calls++;return {results:[]};},external:async()=>{calls++;return {results:[]};},externalKey:'configured',fallbackEnabled:true});
  assert.equal(result.available,false);
  assert.equal(result.privacy.providerReceivesQuery,false);
  const overview=await searchOverview(privateParams,{retrieve:async()=>{calls++;return [];},generate:async()=>{calls++;return null;}});
  assert.equal(overview.available,false);
  assert.equal(calls,0);
});
