import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { normalizeQuery, tokenize, isPrivateIp, normalizeUrl } from '../src/util.mjs';
import { calculate, convertUnits, quickAnswer, timeAnswer } from '../src/answers.mjs';
import { parseQuery, understandQuery } from '../src/query.mjs';
import { parseHtml } from '../src/parser.mjs';
import { SearchDb } from '../src/db.mjs';
import { Indexer } from '../src/indexer.mjs';
import { Embeddings } from '../src/embeddings.mjs';
import { SearchEngine } from '../src/search.mjs';
import { BazCrawler } from '../src/crawler.mjs';
import { Webmaster } from '../src/webmaster.mjs';

const cfg={semantic:true,ollamaEnabled:false,pageSize:10,maxPageSize:50,queryLogging:false,semanticCandidateLimit:100,userAgent:'BazaaraBot/1.0',requestTimeoutMs:1000,maxHtmlBytes:1000000,allowPrivateNetwork:true,renderJs:false,defaultCrawlDelayMs:0,maxDepth:1,maxUrlsPerSeed:20,batchSize:10,recrawlDays:7};

test('private ingestion and retrieval never call configured model providers or public corrections',async()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'bazaara-private-model-')),db=new SearchDb(path.join(directory,'index.sqlite'));
  const calls=[],provider={embed:async text=>{calls.push(text);throw new Error('Configured remote model was called');}};
  const privateConfig={...cfg,ollamaEnabled:true,queryLogging:true};
  const indexer=new Indexer(db,provider,privateConfig),engine=new SearchEngine(db,provider,privateConfig);
  const url='https://files.example/alice-invoice';
  const document={url,canonical_url:url,domain:'files.example',title:'Alice confidential invoice',description:'Owner-scoped document',body:'Invoice for Pangolin project with confidential payment amount.',language:'en',content_type:'text/plain',status_code:200,published_at:null,fetched_at:new Date().toISOString(),content_hash:'private-model-guard',word_count:9,indexable:true,is_news:false,is_video:false,is_product:false,is_book:false,quality_score:.8,freshness_score:.7,links:[],images:[],policy:{visibility:'private',ownerId:'alice',tenantId:'personal:alice',safety:'safe'}};
  try{
    await indexer.indexDocument(document);assert.equal(calls.length,0);
    const vector=db.db.prepare('SELECT provider,model FROM document_embeddings').get();assert.deepEqual({...vector},{provider:'bazaara-local',model:'feature-hash-concepts-v2'});
    engine.didYouMean=()=>{throw new Error('Public correction lookup must not receive a private query');};
    engine.suggest=()=>{throw new Error('Public suggestions must not receive a private query');};
    const privateScope={ownerId:'alice',tenantId:'personal:alice'};
    const result=await engine.search('pangolin invoice',{privateScope,logQuery:true});assert.equal(result.results.length,1);assert.equal(result.scope,'private');assert.equal(result.semantic.provider,'bazaara-local');assert.deepEqual(result.relatedQueries,[]);assert.equal(result.didYouMean,null);
    const absent=await engine.search('unknown confidential term',{privateScope,logQuery:true});assert.equal(absent.results.length,0);assert.equal(absent.didYouMean,null);assert.equal(absent.correctedQuery,null);assert.equal(calls.length,0);assert.equal(db.db.prepare('SELECT COUNT(*) n FROM query_log').get().n,0);
    await assert.rejects(engine.search('public web query'),/Configured remote model was called/);assert.equal(calls.length,1);
    await assert.rejects(indexer.indexDocument({...document,url:'https://publisher.example/public',canonical_url:'https://publisher.example/public',domain:'publisher.example',content_hash:'public-model-check',policy:{visibility:'public',safety:'safe'}}),/Configured remote model was called/);assert.equal(calls.length,2);
  }finally{db.close();fs.rmSync(directory,{recursive:true,force:true});}
});
async function fixture(work){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bazaara-production-')),db=new SearchDb(path.join(dir,'index.sqlite'));
  const embeddings=new Embeddings(cfg),indexer=new Indexer(db,embeddings,cfg),engine=new SearchEngine(db,embeddings,cfg),crawler=new BazCrawler(db,indexer,cfg);
  let id=0;
  const add=async(title,body,extra={})=>{const url=extra.url||`https://example.com/${++id}`;return indexer.indexDocument({url,canonical_url:url,domain:new URL(url).hostname,title,body,description:'',language:'en',content_type:'text/html',status_code:200,published_at:'2026-09-01T12:00:00Z',fetched_at:new Date().toISOString(),content_hash:`hash${++id}`,word_count:body.split(/\s+/).length,indexable:true,quality_score:.8,freshness_score:.7,links:[],images:[],...extra});};
  try{await work({db,indexer,engine,crawler,add});}finally{db.close();fs.rmSync(dir,{recursive:true,force:true});}
}

test('missing main database preserves orphan WAL and SHM files without creating a replacement',()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'bazaara-orphan-index-'));
  try{
    for(const suffixes of [['-wal'],['-shm'],['-wal','-shm']]){
      const folder=path.join(directory,suffixes.join('_'));fs.mkdirSync(folder);
      const database=path.join(folder,'index.sqlite');
      const originals=new Map(suffixes.map((suffix,i)=>[`${database}${suffix}`,Buffer.from([0,255,17,i,34,0,128,79])]));
      for(const [file,bytes] of originals)fs.writeFileSync(file,bytes);
      assert.throws(()=>new SearchDb(database),error=>{
        assert.match(error.message,/Refusing to create a replacement database/);
        assert.match(error.message,/verified backup/);
        assert.match(error.message,/fresh BAZAARA_SEARCH_DATA directory/);
        assert.match(error.message,/Leave the recovery files untouched/);
        return true;
      });
      assert.equal(fs.existsSync(database),false);
      assert.deepEqual(fs.readdirSync(folder).sort(),suffixes.map(suffix=>`index.sqlite${suffix}`).sort());
      for(const [file,bytes] of originals)assert.deepEqual(fs.readFileSync(file),bytes);
    }
  }finally{fs.rmSync(directory,{recursive:true,force:true});}
});

test('a fresh index directory creates and reopens a normal empty database',()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'bazaara-fresh-index-'));
  try{
    const database=path.join(directory,'new-data','index.sqlite'),db=new SearchDb(database);
    try{
      assert.equal(db.status().publicIndexableDocuments,0);
      assert.equal(fs.existsSync(`${database}-wal`),true);
      const concurrent=new SearchDb(database);
      try{assert.equal(concurrent.status().publicIndexableDocuments,0);}finally{concurrent.close();}
    }finally{db.close();}
    assert.equal(fs.existsSync(database),true);
    const reopened=new SearchDb(database);
    try{assert.equal(reopened.status().publicIndexableDocuments,0);}finally{reopened.close();}
  }finally{fs.rmSync(directory,{recursive:true,force:true});}
});

test('empty or non-SQLite main databases preserve all main and recovery bytes',()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'bazaara-invalid-index-'));
  try{
    for(const [label,main] of [['empty',Buffer.alloc(0)],['not-sqlite',Buffer.alloc(256,77)],['truncated-header',Buffer.from('SQLite format 3\0')]]){
      const folder=path.join(directory,label);fs.mkdirSync(folder);
      const database=path.join(folder,'index.sqlite');
      const originals=new Map([[database,main],[`${database}-wal`,Buffer.from([255,0,4,19])],[`${database}-shm`,Buffer.from([9,0,8,27])]]);
      for(const [file,bytes] of originals)fs.writeFileSync(file,bytes);
      assert.throws(()=>new SearchDb(database),/missing or invalid while SQLite recovery files remain/);
      assert.deepEqual(fs.readdirSync(folder).sort(),['index.sqlite','index.sqlite-shm','index.sqlite-wal']);
      for(const [file,bytes] of originals)assert.deepEqual(fs.readFileSync(file),bytes);
    }
  }finally{fs.rmSync(directory,{recursive:true,force:true});}
});

test('normalization preserves currency and technical languages; reserved destinations rejected',()=>{
  assert.equal(normalizeQuery('  C++   PRICE  $500  '),'c++ price $500');
  assert.deepEqual(tokenize('C++ C# C $500'),['c++','c#','c','$500']);
  assert.equal(isPrivateIp('::ffff:127.0.0.1'),true);assert.equal(isPrivateIp('100.64.0.1'),true);
  assert.equal(normalizeUrl('https://user:password@example.com/'),null);
});

test('arithmetic never evals code and SI conversion/time reflect defined data',()=>{
  assert.equal(calculate('2+5*4'),22);assert.equal(calculate('-2^2'),-4);assert.equal(calculate('(2+5)*4'),28);
  assert.equal(calculate('1/0'),null);assert.equal(calculate('process.exit()'),null);assert.equal(calculate('2^1001'),null);
  assert.equal(convertUnits('10 km in miles').value,6.21371192237);
  assert.equal(convertUnits('32 fahrenheit to celsius').value,0);assert.equal(convertUnits('-500 celsius to kelvin'),null);
  assert.equal(convertUnits('10 kg in km'),null);
  const time=timeAnswer('time in Lagos',new Date('2026-10-07T12:00:00Z'));
  assert.equal(time.zone,'Africa/Lagos');assert.match(time.value,/01:00:00 PM|13:00:00/);
  assert.equal(quickAnswer('weather Lagos'),null);assert.equal(quickAnswer('50 USD in NGN'),null);
});

test('query analysis distinguishes private, pricing, local and live-data intents',()=>{
  assert.equal(understandQuery('my invoice from FABUELLA').requiresAuthentication,true);
  const query=understandQuery('Samsung Galaxy S26 Ultra price in Nigeria');
  assert.equal(query.intent,'shopping');assert.equal(query.entities.some(x=>x.type==='product'),true);
  assert.equal(understandQuery('nearest pharmacy').intent,'places');
  assert.equal(understandQuery('50 USD to NGN').requiresProvider,true);
  assert.equal(parseQuery('hello after:not-a-date').operators.after,null);
});

test('operators exclude terms/sites and preserve exact phrases and OR branches',async()=>fixture(async({engine,add})=>{
  await add('Red fox guide','The red fox is an animal native to several regions.',{url:'https://example.com/red.pdf',content_type:'application/pdf'});
  await add('Blue sky guide','A guide to the blue sky and atmospheric scattering.',{url:'https://sub.example.com/sky'});
  await add('Unrelated fox','A fox near a red river and a blue painted sky.',{url:'https://evil-example.com/fox'});
  assert.equal((await engine.search('"red fox"')).results.length,1);
  assert.equal((await engine.search('"red fox" OR "blue sky"')).results.length,2);
  assert.equal((await engine.search('guide site:example.com -sky')).results[0].title,'Red fox guide');
  assert.equal((await engine.search('fox site:example.com')).results.length,1);
  assert.equal((await engine.search('guide filetype:pdf')).results.length,1);
  assert.equal((await engine.search('intitle:"blue sky"')).results.length,1);
  assert.equal((await engine.search('guide after:2026-10-01')).results.length,0);
  assert.equal((await engine.search('guide before:2026-10-01')).results.length,2);
}));

test('symbol relevance avoids confusing C++ with C and currency with bare amounts',async()=>fixture(async({engine,add})=>{
  await add('C++ tutorial','C++ programming language lessons and tutorials.');
  await add('C tutorial','C programming language lessons and tutorials.');
  await add('Under $500','A phone under $500 meets this price budget.');
  await add('Number 500','The number 500 is an integer used in mathematics.');
  assert.deepEqual((await engine.search('C++')).results.map(x=>x.title),['C++ tutorial']);
  assert.deepEqual((await engine.search('$500')).results.map(x=>x.title),['Under $500']);
}));

test('hybrid candidates match declared synonym concepts rather than random collisions',async()=>fixture(async({engine,add})=>{
  await add('Affordable smartphones','Affordable smartphones offer excellent photography and battery endurance.');
  await add('Cooking with carrots','A healthy dinner recipe for fresh carrots and tomatoes.');
  const response=await engine.search('cheap phone camera');
  assert.equal(response.results.length,1);assert.equal(response.results[0].title,'Affordable smartphones');
  assert.equal(response.semantic.method,'feature-hash-with-explicit-concepts');
}));

test('public and tenant/private retrieval stay separated including suggestions and duplicates',async()=>fixture(async({engine,add,db})=>{
  await add('Public invoice guide','Invoice guide for public accounting reference.');
  await add('Alice private invoice','Alice confidential invoice with amount and booking details.',{policy:{visibility:'private',ownerId:'alice',tenantId:'one'},content_hash:'private-shared'});
  await add('Bob private invoice','Alice confidential invoice with amount and booking details.',{policy:{visibility:'private',ownerId:'bob',tenantId:'one'},content_hash:'private-shared'});
  const publicResults=await engine.search('invoice');assert.equal(publicResults.results.length,1);assert.equal(publicResults.results[0].scope,'public');
  const alice=await engine.search('invoice',{privateScope:{ownerId:'alice',tenantId:'one'}});assert.equal(alice.results.length,1);assert.equal(alice.results[0].title,'Alice private invoice');
  assert.equal((await engine.search('invoice',{privateScope:{ownerId:'alice',tenantId:'two'}})).results.length,0);
  assert.equal(engine.suggest('alice').length,0);
  assert.equal(db.status().publicIndexableDocuments,1);
  assert.equal((await engine.retrieveForNova('invoice')).evidence.some(x=>/private/.test(x.title)),false);
}));

test('logging requires consent and never promotes personal queries to autocomplete',async()=>fixture(async({engine,db,add})=>{
  await add('Public book','Book reference includes public reading materials.');
  await engine.search('my booking secret 123');assert.equal(db.db.prepare('SELECT COUNT(*) n FROM query_log').get().n,0);
  engine.config={...cfg,queryLogging:true};
  await engine.search('private email address',{incognito:true,logQuery:true});assert.equal(db.db.prepare('SELECT COUNT(*) n FROM query_log').get().n,0);
  await engine.search('book',{logQuery:true});assert.equal(db.db.prepare('SELECT COUNT(*) n FROM query_log').get().n,1);
  db.logQuery('Private unapproved popular query',3);assert.equal(engine.suggest('private').length,0);
  db.addSuggestion('pornography',5000,'curated');assert.equal(engine.suggest('porn').length,0);
}));

test('SafeSearch and malicious labels filter results even with safe off; image dimensions apply',async()=>fixture(async({engine,add})=>{
  await add('Photo ordinary','Photo ordinary landscape from a legitimate publisher.',{policy:{safety:'safe'},images:[{url:'https://example.com/large.jpg',width:1400,height:900},{url:'https://example.com/small.png',width:200,height:400}]});
  await add('Photo explicit','Photo explicit adult content index record.',{policy:{safety:'explicit'}});
  await add('Photo malware','Photo malware destination record.',{policy:{safety:'malware'}});
  assert.equal((await engine.search('photo',{safe:'strict'})).results.length,1);
  assert.equal((await engine.search('photo',{safe:'off'})).results.length,2);
  const images=await engine.images('photo',{imageSize:'large',imageOrientation:'landscape',imageType:'jpg'});assert.equal(images.results.length,1);assert.equal(images.results[0].safetyClassified,false);
  assert.equal((await engine.images('photo',{safe:'strict'})).results.length,0);
}));

test('parser preserves main content and structured provenance and obeys Bazaara-specific noindex',()=>{
  const html='<html><head><title>Product</title><meta name="bazaarabot" content="noindex,nofollow"><script type="application/ld+json">{"@type":"Product","name":"Camera","offers":{"price":"500","priceCurrency":"USD"}}</script></head><body><nav>'+ 'menu '.repeat(100) +'</nav><article>'+ 'main product description '.repeat(10) +'</article></body></html>';
  const doc=parseHtml(html,'https://example.com/product');assert.equal(doc.indexable,false);assert.equal(doc.follow_links,false);assert.equal(doc.body.includes('menu'),false);assert.equal(doc.structured_data[0].offers.price,'500');
});

test('webmaster ownership guards inspection, queues requests, removes and persists block through recrawl',async()=>fixture(async({engine,add,db,crawler,indexer})=>{
  const tools=new Webmaster(db,crawler,cfg),property=tools.register('alice','example.com');
  assert.throws(()=>tools.recrawl('alice',property.id,'https://example.com/page'),/Verify/);
  db.db.prepare('UPDATE webmaster_properties SET verified_at=? WHERE id=?').run(new Date().toISOString(),property.id);
  assert.throws(()=>tools.inspect('bob',property.id,'https://example.com/page'),/not found/);
  assert.throws(()=>tools.recrawl('alice',property.id,'https://evil-example.com/page'),/belong/);
  await add('Removal test page','Removal test page content and indexed evidence for website owners.',{url:'https://example.com/page'});
  assert.equal(tools.inspect('alice',property.id,'https://example.com/page').indexed,true);
  const request=tools.removal('alice',{propertyId:property.id,url:'https://example.com/page',reason:'site_owner'});assert.equal(request.status,'approved');
  assert.equal((await engine.search('removal test')).results.length,0);
  await add('Removal test page','Removal test page content and indexed evidence for website owners.',{url:'https://example.com/page'});
  assert.equal((await engine.search('removal test')).results.length,0);
  const legal=tools.removal('alice',{propertyId:property.id,url:'https://example.com/legal',reason:'copyright',evidence:'Ownership statement'});assert.equal(legal.status,'pending');
}));

test('crawler conditional refresh preserves 503 data, removes 410, honors X-Robots and fails closed on robots outage',async()=>fixture(async({engine,db,crawler})=>{
  let mode='normal',robotStatus=200;
  const server=http.createServer((req,res)=>{
    if(req.url==='/robots.txt'){res.writeHead(robotStatus,{'content-type':'text/plain'});return res.end('User-agent: BazaaraBot\nAllow: /');}
    if(mode==='gone'){res.writeHead(410);return res.end();}
    if(mode==='error'){res.writeHead(503);return res.end();}
    if(req.headers['if-none-match']==='"v1"'&&mode==='normal'){res.writeHead(304);return res.end();}
    res.writeHead(200,{'content-type':'text/html',etag:'"v1"',...(mode==='noindex'?{'x-robots-tag':'noindex'}:{})});res.end('<html><head><title>Refresh Test</title></head><body><main>'+ 'owned refresh test content '.repeat(30) +'</main></body></html>');
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const url=`http://127.0.0.1:${server.address().port}/page`;
  const crawl=async()=>{db.enqueue(url,{revisit:true});return (await crawler.crawlBatch(1)).results[0];};
  try{
    assert.equal((await crawl()).status,'indexed');assert.equal((await crawl()).status,'unchanged');
    mode='error';assert.equal((await crawl()).status,'error');assert.equal((await engine.search('refresh test')).results.length,1);
    mode='gone';assert.equal((await crawl()).status,'removed');assert.equal((await engine.search('refresh test')).results.length,0);
    mode='noindex';assert.equal((await crawl()).indexable,false);
    db.db.prepare('DELETE FROM domains').run();robotStatus=503;mode='normal';assert.equal((await crawl()).status,'error');
  }finally{await new Promise(resolve=>server.close(resolve));}
}));

test('reports persist review workflow without auto-removing results and expire by retention',async()=>fixture(async({db,add,engine})=>{
  const {ResultReports}=await import('../src/reports.mjs');
  const intake=new ResultReports(db,{retentionDays:30});
  await add('Reported page','Reported page has public search content for review.',{url:'https://example.com/reported'});
  assert.throws(()=>intake.submit({url:'http://127.0.0.1/admin',reason:'unsafe'}),/Private/);
  assert.throws(()=>intake.submit({url:'javascript:alert(1)',reason:'unsafe'}),/valid public/);
  assert.throws(()=>intake.submit({url:'https://example.com/reported',reason:'anything'}),/supported/);
  const report=intake.submit({url:'https://example.com/reported',reason:'outdated',notes:'The date looks incorrect.'});
  assert.equal(report.status,'received');assert.equal(intake.list().length,1);
  assert.equal(intake.review(report.reportId,{status:'reviewing'}).resultAutomaticallyRemoved,false);
  assert.equal((await engine.search('reported page')).results.length,1);
  db.db.prepare('UPDATE result_reports SET created_at=? WHERE id=?').run('2020-01-01T00:00:00Z',report.reportId);intake.purge();assert.equal(intake.list().length,0);
}));

test('Strict SafeSearch fails closed for unclassified web and images and preserves explicit safe labels',async()=>fixture(async({engine,add})=>{
  await add('Unknown safety source','Safety policy description in a source that has not been classified.',{images:[{url:'https://example.com/unclassified.jpg'}]});
  await add('Reviewed safety source','Safety policy description in a source with a reviewed safe label.',{policy:{safety:'safe'},images:[{url:'https://example.com/reviewed.jpg',visualSafety:'safe'},{url:'https://example.com/unknown.jpg'}]});
  await add('Private safety source','Safety policy description in private content.',{policy:{visibility:'private',ownerId:'alice',tenantId:'one',safety:'safe'},images:[{url:'https://example.com/private.jpg',visualSafety:'safe'}]});
  const strict=await engine.search('safety',{safe:'strict',language:'auto'});assert.equal(strict.results.length,1);assert.equal(strict.results[0].title,'Reviewed safety source');
  const moderate=await engine.search('safety',{safe:'moderate'});assert.equal(moderate.results.length,2);assert.equal(moderate.warnings.some(x=>x.includes('cannot guarantee')),true);
  const images=await engine.images('safety',{safe:'strict'});assert.equal(images.results.length,1);assert.equal(images.results[0].imageUrl,'https://example.com/reviewed.jpg');assert.equal(images.results[0].safetyClassified,true);
}));

test('noindex does not leak through vectors, image search, suggestions or Nova',async()=>fixture(async({engine,add})=>{
  await add('Hidden camera manual','Camera manual indexed confidentially but explicitly not searchable.',{indexable:false,images:[{url:'https://example.com/hidden.jpg',visualSafety:'safe'}],policy:{safety:'safe'}});
  assert.equal((await engine.search('camera manual')).results.length,0);
  assert.equal((await engine.images('camera manual')).results.length,0);
  assert.equal(engine.suggest('hidden').length,0);
  assert.equal((await engine.retrieveForNova('camera manual')).evidence.length,0);
}));

test('offline human relevance evaluation reports metrics without logging and backup is consistent',async()=>fixture(async({engine,add,db})=>{
  const {evaluateSearch}=await import('../src/evaluate.mjs');
  await add('Indexed camera reference','Camera reference discusses photography and lenses.',{url:'https://example.com/camera'});
  const evaluation=await evaluateSearch(engine,[{query:'camera',relevantUrls:['https://example.com/camera']}],{k:5});
  assert.equal(evaluation.precisionAtK,.2);assert.equal(evaluation.recallAtK,1);assert.equal(evaluation.mrr,1);assert.equal(evaluation.ndcgAtK,1);
  assert.equal(db.db.prepare('SELECT COUNT(*) n FROM query_log').get().n,0);
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'bazaara-backup-'));try{
    const target=path.join(directory,'snapshot.sqlite'),backup=db.backup(target);assert.equal(backup.bytes>0,true);
    assert.throws(()=>db.backup(target),/already exists/);
    const copied=new SearchDb(target);try{assert.equal(copied.status().publicIndexableDocuments,1);}finally{copied.close();}
  }finally{fs.rmSync(directory,{recursive:true,force:true});}
}));
