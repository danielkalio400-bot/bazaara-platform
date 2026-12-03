import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readCorpusManifest, importPreparedCorpus } from '../src/corpus.mjs';
import { extractDocument, extractPlace } from '../src/documents.mjs';
import { SearchDb } from '../src/db.mjs';
import { Indexer } from '../src/indexer.mjs';
import { SearchEngine } from '../src/search.mjs';
import { Embeddings } from '../src/embeddings.mjs';
import { BazCrawler } from '../src/crawler.mjs';

const config={semantic:false,ollamaEnabled:false,pageSize:10,maxPageSize:50,queryLogging:false};
const permitted=(url,body,extra={})=>({url,body,indexPermission:true,visibility:'public',license:'Test-owned content',attribution:'Test publisher',...extra});
async function fixture(run){
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'bazaara-corpus-test-'));const db=new SearchDb(path.join(root,'index.sqlite'));const embeddings=new Embeddings(config),indexer=new Indexer(db,embeddings,config),engine=new SearchEngine(db,embeddings,config);
  const manifest=async(records,name='corpus.json')=>{const file=path.join(root,name);await fs.writeFile(file,name.endsWith('.jsonl')?records.map(record=>JSON.stringify(record)).join('\n'):JSON.stringify(records));return file;};
  try{await run({root,db,indexer,engine,manifest});}finally{db.close();await fs.rm(root,{recursive:true,force:true});}
}

test('corpus import retrieves arbitrary terms, diacritics, technical names and unspaced languages without external search',()=>fixture(async({root,indexer,engine,manifest,db})=>{
  await fs.writeFile(path.join(root,'guide.md'),'# Crème engineering\nZygomorphic plants share unusual symmetry; café builders write C++ and C# tools.');
  const records=[permitted('https://publisher.example/guide','',{file:'guide.md',body:undefined,language:'fr'}),permitted('https://publisher.example/zh','北京欢迎探索科学和量子物理学的新发现。',{language:'zh'}),permitted('https://publisher.example/ar','دليل التعلم والبحث في العلوم والفلك',{language:'ar'}),permitted('https://publisher.example/ru','Исследование квантовой физики и библиотек',{language:'ru'})];
  const summary=await importPreparedCorpus(await readCorpusManifest(await manifest(records)),indexer);assert.equal(summary.imported,4);assert.equal(summary.atomic,true);
  for(const [query,expected] of [['zygomorphic','guide'],['cafe','guide'],['C++','guide'],['量子物理','zh'],['量','zh'],['العلوم','ar'],['квантовой','ru']]){
    const results=await engine.search(query);assert.equal(results.results.length,1,query);assert.ok(results.results[0].url.endsWith(expected),query);assert.equal(results.results[0].provenance.method,'operator-import');
  }
  assert.equal(db.coverage().publicDocuments,4);assert.equal(db.coverage().importedPublicDocuments,4);assert.equal(db.db.prepare('SELECT COUNT(*) n FROM query_log').get().n,0);
}));

test('permission and ACL validation never defaults invalid private input to public',()=>fixture(async({manifest,indexer,db})=>{
  for(const changes of [{indexPermission:false},{visibility:'mailbox'},{visibility:'private'},{visibility:'public',tenantId:'tenant'},{license:''},{attribution:''},{safety:'verified-safe'}]){
    await assert.rejects(readCorpusManifest(await manifest([permitted('https://publisher.example/no','Confidential source',{...changes})])));
  }
  await assert.rejects(indexer.indexDocument({url:'https://publisher.example/invalid',body:'private',policy:{visibility:'mailbox'}}),/refusing/);
  assert.equal(db.status().documents,0);
}));

test('a private document and its policy commit atomically even outside a corpus batch',()=>fixture(async({root,indexer,manifest,db})=>{
  const observer=new SearchDb(path.join(root,'index.sqlite'));const original=db.setPolicy.bind(db);
  try{
    db.setPolicy=(id,policy)=>{assert.equal(observer.status().documents,0);throw new Error('Simulated policy persistence failure');};
    const prepared=await readCorpusManifest(await manifest([permitted('https://files.example/private','Must never become public during ingestion',{visibility:'private',ownerId:'alice',tenantId:'one'})]));
    await assert.rejects(indexer.indexDocument(prepared.documents[0]),/persistence failure/);
    assert.equal(db.status({includePrivate:true}).documents,0);assert.equal(observer.status().documents,0);
    db.setPolicy=original;await indexer.indexDocument(prepared.documents[0]);assert.equal(observer.status().documents,0);assert.equal(observer.status({includePrivate:true}).documents,1);
  }finally{db.setPolicy=original;observer.close();}
}));

test('all records validate before indexing and scope conflict rolls back documents, sources, suggestions and embeddings',()=>fixture(async({manifest,indexer,db,engine})=>{
  const privateRecord=permitted('https://files.example/private','Pangolin private invoice for owner Alice',{visibility:'private',ownerId:'alice',tenantId:'one',language:'zz-private',isNews:true,images:[{url:'https://files.example/private.jpg',visualSafety:'safe'}]});
  await importPreparedCorpus(await readCorpusManifest(await manifest([privateRecord])),indexer);
  const prior=db.db.prepare('SELECT COUNT(*) n FROM documents').get().n;
  await assert.rejects(readCorpusManifest(await manifest([permitted('https://publisher.example/early','public metadata'),permitted('https://publisher.example/invalid','bad',{indexPermission:false})])),/record 2/);
  await assert.rejects(importPreparedCorpus(await readCorpusManifest(await manifest([permitted('https://publisher.example/early','Pangolin public source'),{...privateRecord,ownerId:'bob'}])),indexer),/rolled back/);
  assert.equal(db.db.prepare('SELECT COUNT(*) n FROM documents').get().n,prior);assert.equal(db.status().documents,0);assert.equal(db.status().newsDocuments,0);assert.equal(db.status().images,0);assert.equal(db.status().domains,0);assert.equal(db.coverage().publicDocuments,0);assert.deepEqual(db.coverage().languages,[]);assert.equal(engine.suggest('pangolin').length,0);
  assert.equal((await engine.search('pangolin')).results.length,0);assert.equal((await engine.search('pangolin',{privateScope:{ownerId:'alice',tenantId:'one'}})).results.length,1);assert.equal((await engine.search('pangolin',{privateScope:{ownerId:'alice',tenantId:'two'}})).results.length,0);
  assert.deepEqual(db.requeueDocuments(),[]);
}));

test('file imports enforce the allowed root including symlinks, UTF-8 and byte limits',()=>fixture(async({root,manifest})=>{
  await assert.rejects(readCorpusManifest(await manifest([permitted('https://publisher.example/escape','',{body:undefined,file:'../outside.txt'})])),/record 1/);
  const outside=await fs.mkdtemp(path.join(os.tmpdir(),'bazaara-outside-'));
  try{await fs.writeFile(path.join(outside,'secret.txt'),'do not publish');await fs.symlink(path.join(outside,'secret.txt'),path.join(root,'escape.txt'));await assert.rejects(readCorpusManifest(await manifest([permitted('https://publisher.example/escape','',{body:undefined,file:'escape.txt'})])),/escapes/);}finally{await fs.rm(outside,{recursive:true,force:true});}
  await assert.rejects(extractDocument(Buffer.from([0xc0,0xaf]),'https://publisher.example/text'),/UTF-8/);
  await assert.rejects(extractDocument(Buffer.alloc(8000001),'https://publisher.example/text'),/8 MB/);
  await assert.rejects(extractDocument(Buffer.from('not PDF'),'https://publisher.example/file.pdf',{format:'pdf'}),/signature/);
  await assert.rejects(extractDocument(Buffer.from('%PDF-1.4'),'https://publisher.example/file.pdf',{format:'pdf',pdfExtractor:path.join(root,'missing-pdftotext')}),/trusted Poppler/);
}));

test('JSONL HTML import honors noindex and extracts data-rich vertical metadata',()=>fixture(async({manifest,indexer,engine,db})=>{
  const html='<html lang="en"><head><title>Not for indexing</title><meta name="robots" content="noindex"></head><body><main>Operator permission cannot override publisher noindex guidance.</main></body></html>';
  const records=[permitted('https://publisher.example/noindex',html,{format:'html'}),permitted('https://publisher.example/product','A permitted independent merchant catalog.',{structuredData:[{'@type':'Product',name:'Ultramarine running shoe',sku:'SHOE-823',offers:{'@type':'Offer',price:'34.50',priceCurrency:'NGN'}}]}),permitted('https://publisher.example/place','A permitted cultural directory record.',{structuredData:[{'@type':'Place',name:'Ikoyi Observatory',address:{streetAddress:'12 Example Street',addressLocality:'Lagos'},geo:{latitude:6.45,longitude:3.43}}]}),permitted('https://publisher.example/book','An authorized library catalog listing.',{structuredData:[{'@type':'Book',name:'Celestial Atlas',isbn:'9781234567890',author:{name:'Test author'}}]})];
  await importPreparedCorpus(await readCorpusManifest(await manifest(records,'corpus.jsonl')),indexer);
  assert.equal(db.coverage().publicDocuments,3);assert.equal((await engine.search('publisher noindex')).results.length,0);
  const product=await engine.shopping('Ultramarine');assert.equal(product.results.length,1);assert.equal(product.results[0].isProduct,true);assert.equal(product.results[0].structuredData[0].offers.price,'34.50');
  assert.equal((await engine.books('9781234567890')).results.length,1);
  const place=await engine.places('Ikoyi');assert.equal(place.results.length,1);assert.equal(place.results[0].place.latitude,6.45);assert.match(place.results[0].place.address,/Lagos/);
  assert.equal((await engine.places('Ultramarine')).results.length,0);
  assert.equal(extractPlace([{'@type':'Place',name:'Invalid coordinates',geo:{latitude:999,longitude:0},address:'Known address'}]).latitude,null);
}));

test('crawler bounds each allowed host and does not discover cross-host URLs or publish private-cache responses',()=>fixture(async({db,indexer,engine})=>{
  const server=http.createServer((request,response)=>{
    if(request.url==='/robots.txt'){response.writeHead(200,{'content-type':'text/plain'});return response.end('User-agent: *\nAllow: /');}
    if(request.url==='/private'){response.writeHead(200,{'content-type':'text/plain','cache-control':'private'});return response.end('private account confidential subscriber record');}
    if(request.url==='/note.txt'){response.writeHead(200,{'content-type':'text/plain'});return response.end('A genuine text resource containing astrophotometry and reference observations.');}
    response.writeHead(200,{'content-type':'text/html'});response.end('<title>Permitted host</title><main>Read permitted textual astronomy resources and other references.</main><a href="/note.txt">Note</a><a href="/private">Private</a><a href="https://unrequested.example/infinite">External</a><a href="/extra1">Extra1</a><a href="/extra2">Extra2</a>');
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin=`http://127.0.0.1:${server.address().port}`;
  try{
    const crawler=new BazCrawler(db,indexer,{...config,userAgent:'CorpusTest/1.0',requestTimeoutMs:2000,maxHtmlBytes:100000,allowPrivateNetwork:true,renderJs:false,ignoreRobots:false,defaultCrawlDelayMs:0,maxDepth:4,maxUrlsPerSeed:100,maxPagesPerHost:3,maxFrontierPending:4,recrawlDays:7});
    assert.equal((await crawler.seed([`${origin}/`],{discoverSitemaps:false})).length,1);await crawler.crawlBatch(1);assert.equal(db.db.prepare('SELECT COUNT(*) n FROM crawl_queue').get().n,3);assert.equal(db.db.prepare('SELECT id FROM crawl_queue WHERE domain=?').get('unrequested.example'),undefined);
    const next=await crawler.crawlBatch(10);assert.ok(next.results.some(result=>result.status==='private_cache_excluded'));assert.equal((await engine.search('astrophotometry')).results.length,1);assert.equal((await engine.search('confidential')).results.length,0);
  }finally{await new Promise(resolve=>server.close(resolve));}
}));

test('CJK lexical rebuild upgrades existing owned indexes without changing document policy',()=>fixture(async({manifest,indexer,db,engine})=>{
  await importPreparedCorpus(await readCorpusManifest(await manifest([permitted('https://publisher.example/zh','科学探索自然与量子物理现象',{language:'zh',safety:'safe'})])),indexer);
  db.db.exec('DELETE FROM documents_fts');db.db.exec('INSERT INTO documents_fts(rowid,title,description,body) SELECT id,title,description,body FROM documents WHERE indexable=1');
  assert.equal((await engine.search('量子物理',{safe:'strict'})).results.length,0);assert.equal(db.rebuildLexicalIndex().documents,1);assert.equal((await engine.search('量子物理',{safe:'strict'})).results.length,1);
}));

test('real trusted PDF extraction indexes genuine text and fails empty scanned content',async(context)=>{
  if(spawnSync('pdftotext',['-v'],{windowsHide:true}).error){context.skip('Trusted Poppler executable is not installed in this environment');return;}
  function pdf(text){
    const content=`BT /F1 18 Tf 40 150 Td (${text}) Tj ET`;
    const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 200] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',`<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`];
    let output='%PDF-1.4\n';const offsets=[0];for(let index=0;index<objects.length;index++){offsets.push(Buffer.byteLength(output));output+=`${index+1} 0 obj\n${objects[index]}\nendobj\n`;}
    const start=Buffer.byteLength(output);output+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n${offsets.slice(1).map(offset=>`${String(offset).padStart(10,'0')} 00000 n `).join('\n')}\ntrailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;return Buffer.from(output);
  }
  const doc=await extractDocument(pdf('Permitted asteroseismology research handbook'),'https://publisher.example/reference.pdf',{format:'pdf'});assert.match(doc.body,/asteroseismology/);assert.equal(doc.content_type,'application/pdf');
  await assert.rejects(extractDocument(pdf(''),'https://publisher.example/empty.pdf',{format:'pdf'}),/no extractable text/);
});

test('operator CLI writes the selected index and real HTTP exposes only permitted public coverage and authenticated private results',async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'bazaara-corpus-http-'));const dataDir=path.join(root,'selected-index');
  const manifest=path.join(root,'corpus.json');const records=[permitted('https://publisher.example/science','Asteroseismic investigations describe stars and their oscillations',{language:'en'}),permitted('https://files.example/private','Private pangolin invoices are owner-scoped',{visibility:'private',ownerId:'alice',tenantId:'one',language:'zz-private'})];
  await fs.writeFile(manifest,JSON.stringify(records));
  const importer=fileURLToPath(new URL('../../../scripts/automation/ingest-bazaara-search-corpus.mjs',import.meta.url));
  const env={...process.env,BAZAARA_SEARCH_SEMANTIC:'0',BAZAARA_OLLAMA_ENABLED:'0',BAZBOT_AUTO_CRAWL:'0',BAZAARA_SEARCH_QUERY_LOG:'0'};
  const dry=spawnSync(process.execPath,[importer,'--manifest',manifest,'--dry-run'],{cwd:root,env,encoding:'utf8',timeout:10000});assert.equal(dry.status,0,dry.stderr);assert.equal(JSON.parse(dry.stdout).applied,false);await assert.rejects(fs.access(dataDir));
  const imported=spawnSync(process.execPath,[importer,'--manifest',manifest,'--data-dir',dataDir],{cwd:root,env,encoding:'utf8',timeout:10000});assert.equal(imported.status,0,imported.stderr);assert.equal(JSON.parse(imported.stdout).imported,2);
  const reservation=http.createServer();await new Promise(resolve=>reservation.listen(0,'127.0.0.1',resolve));const port=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));
  const child=spawn(process.execPath,[fileURLToPath(new URL('../src/server.mjs',import.meta.url))],{cwd:root,env:{...env,BAZAARA_SEARCH_DATA:dataDir,BAZAARA_SEARCH_HOST:'127.0.0.1',BAZAARA_SEARCH_PORT:String(port),BAZAARA_PRIVATE_SEARCH_KEY:'temporary-unit-test-only'},stdio:'ignore'});
  try{
    let health;for(let attempt=0;attempt<60;attempt++){try{health=await(await fetch(`http://127.0.0.1:${port}/health`)).json();break;}catch{await new Promise(resolve=>setTimeout(resolve,50));}}
    assert.equal(health?.release,'2026-10-08-v17');assert.equal(health.ready,true);assert.equal(health.metricsEndpoint,'/v1/status');assert.equal(health.status,undefined);assert.equal(health.coverage,undefined);
    const publicResults=await(await fetch(`http://127.0.0.1:${port}/v1/search?q=asteroseismic`)).json();assert.equal(publicResults.results[0].provenance.method,'operator-import');
    const none=await(await fetch(`http://127.0.0.1:${port}/v1/search?q=pangolin`)).json();assert.equal(none.results.length,0);
    assert.equal((await fetch(`http://127.0.0.1:${port}/v1/private/search?q=pangolin`)).status,401);
    const privateResults=await(await fetch(`http://127.0.0.1:${port}/v1/private/search?q=pangolin`,{headers:{authorization:'Bearer temporary-unit-test-only','x-bazaara-owner-id':'alice','x-bazaara-tenant-id':'one'}})).json();assert.equal(privateResults.results.length,1);
    const status=await(await fetch(`http://127.0.0.1:${port}/v1/status`)).json();assert.equal(status.globalWebCoverage,false);assert.equal(status.coverage.importedPublicDocuments,1);assert.equal(status.coverage.publicDocuments,1);assert.equal(status.documents,1);assert.deepEqual(status.coverage.languages,[{language:'en',documents:1}]);
  }finally{child.kill('SIGTERM');await new Promise(resolve=>{if(child.exitCode!==null)resolve();else child.once('exit',resolve);});await fs.rm(root,{recursive:true,force:true});}
});
