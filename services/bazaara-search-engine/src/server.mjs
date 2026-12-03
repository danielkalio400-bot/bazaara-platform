import http from 'node:http';
import crypto from 'node:crypto';
import { config } from './config.mjs';
import { SearchDb } from './db.mjs';
import { Embeddings } from './embeddings.mjs';
import { Indexer } from './indexer.mjs';
import { BazCrawler } from './crawler.mjs';
import { SearchEngine } from './search.mjs';
import { recomputePageRank } from './pagerank.mjs';
import { json, normalizeUrl, readJson } from './util.mjs';
import { quickAnswer } from './answers.mjs';
import { understandQuery } from './query.mjs';
import { Webmaster } from './webmaster.mjs';
import { ResultReports } from './reports.mjs';
import { PublicMetrics } from './metrics.mjs';

const db=new SearchDb(config.dbPath);
const embeddings=new Embeddings(config);
const indexer=new Indexer(db,embeddings,config);
const crawler=new BazCrawler(db,indexer,config);
const search=new SearchEngine(db,embeddings,config);
const webmaster=new Webmaster(db,crawler,config);
const reports=new ResultReports(db,{retentionDays:config.reportRetentionDays});
const metrics=new PublicMetrics(config.dbPath);
const reportRequests=new Map();
const requests=new Map();
function allowedRequest(req){
  const key=req.socket.remoteAddress||'unknown',time=Date.now();let entry=requests.get(key);
  if(!entry||time-entry.time>=60000){entry={time,count:0};requests.set(key,entry);}
  if(requests.size>10000)for(const [ip,value] of requests)if(time-value.time>60000)requests.delete(ip);
  return ++entry.count<=240;
}
function keyMatches(req,key){
  const value=String(req.headers['x-bazaara-admin-key']||req.headers.authorization?.replace(/^Bearer\s+/i,'')||'');
  if(!key||!value)return false;
  return crypto.timingSafeEqual(crypto.createHash('sha256').update(value).digest(),crypto.createHash('sha256').update(key).digest());
}
function searchOptions(p){return {page:p.page,count:p.count||p.limit,type:p.type||p.category||'web',site:p.site,freshnessDays:p.freshnessDays||p.freshness,safe:p.safe||p.safesearch,country:p.country,language:p.language||p.lang,after:p.after,before:p.before,filetype:p.filetype,sort:p.sort,imageSize:p.imageSize,imageOrientation:p.imageOrientation,imageType:p.imageType,imageLicense:p.imageLicense,incognito:p.incognito==='true'||p.incognito==='1',logQuery:p.logQuery==='true'};}
const capabilities={categories:['web','images','news','videos','shopping','books','places','maps','ecosystem'],supportedFilters:['safe','site','freshnessDays','filetype','after','before','language','sort','imageSize','imageOrientation','imageType'],operators:['site','filetype','after','before','intitle','inurl','OR','-','quotes'],countryFilter:false,languageFilter:true,safety:{method:'rules-and-explicit-document-labels',strictRequiresKnownSafe:true,trainedImageClassifier:false,malwareReputationFeed:false},semantic:{localFeatureHash:true,optionalOllama:config.ollamaEnabled,boundedExactScan:true,distributedVectorIndex:false},ingestion:{corpusImport:true,formats:['html','text','markdown','pdf'],permissionAttestationRequired:true,pdfExtractorRequired:true,publicCoverageOnly:true},crawl:{scope:config.crawlAllowedHosts?.length?'explicit-host-allowlist':'explicit-seed-hosts',crossHostDiscovery:false,maxPagesPerHost:config.maxPagesPerHost,maxFrontierPending:config.maxFrontierPending},answerEngines:['calculator','unit','time'],liveDataProviders:[],privateSearch:!!config.privateSearchKey,webmaster:!!config.webmasterKey,resultReports:true,queryLogging:{enabled:config.queryLogging,requiresRequestOptIn:true,incognitoLogged:false,publicAutocompleteFromQueries:false}};

function corsHeaders(req) {
  const origin=req.headers.origin;
  if (!origin) return {'access-control-allow-origin':'*'};
  if (config.cors.includes('*') || config.cors.includes(origin)) return {'access-control-allow-origin':origin,'vary':'Origin'};
  return {};
}
function admin(req) {
  if(config.adminKey==='change-me-before-exposing-the-service'&&!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress))return false;
  return keyMatches(req,config.adminKey);
}
function params(url) { return Object.fromEntries(url.searchParams.entries()); }

const server=http.createServer(async (req,res)=>{
  const cors=corsHeaders(req);
  if(!allowedRequest(req))return json(res,429,{error:'rate_limited',message:'Please try again shortly.'},{...cors,'retry-after':'60'});
  if (req.method==='OPTIONS') {
    res.writeHead(204,{...cors,'access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'content-type,x-bazaara-admin-key,authorization'}); return res.end();
  }
  try {
    const url=new URL(req.url||'/',`http://${req.headers.host||'localhost'}`);
    const p=params(url);

    if (req.method==='GET' && (url.pathname==='/' || url.pathname==='/health' || url.pathname==='/v1/health' || url.pathname==='/health/live' || url.pathname==='/health/ready')) {
      db.db.prepare('SELECT 1').get();
      return json(res,200,{ok:true,ready:true,service:'bazaara-search-engine',version:'1.7.0',release:'2026-10-08-v17',ownedIndex:true,metricsEndpoint:'/v1/status',capabilities},cors);
    }
    if (req.method==='GET' && url.pathname==='/v1/status') {
      const snapshot=await metrics.get();
      return json(res,200,{ok:true,ready:true,service:'bazaara-search-engine',release:'2026-10-08-v17',...snapshot.status,coverage:snapshot.coverage,metrics:{measuredAt:snapshot.measuredAt,stale:snapshot.stale,pending:snapshot.pending===true},autoCrawl:config.autoCrawl,renderJs:config.renderJs,semantic:config.semantic,independent:true,globalWebCoverage:false,distributedIndex:false,externalSearchProviders:0,rankingVersion:'1.6-hybrid-policy',relevanceGuard:true,capabilities},cors);
    }

    if (req.method==='GET' && (url.pathname==='/v1/search' || url.pathname==='/search' || url.pathname==='/api/search')) {
      const opts=searchOptions(p);
      if(![...capabilities.categories,'all'].includes(opts.type))return json(res,400,{error:'unsupported_category',category:opts.type,supported:capabilities.categories},cors);
      const result=opts.type==='images'?await search.images(p.q||p.query||'',opts):await search.search(p.q||p.query||'',opts);
      return json(res,200,result,cors);
    }
    if (req.method==='GET' && url.pathname==='/v1/news') return json(res,200,await search.news(p.q||'',searchOptions(p)),cors);
    if (req.method==='GET' && url.pathname==='/v1/videos') return json(res,200,await search.videos(p.q||'',searchOptions(p)),cors);
    if (req.method==='GET' && url.pathname==='/v1/shopping') return json(res,200,await search.shopping(p.q||'',searchOptions(p)),cors);
    if (req.method==='GET' && url.pathname==='/v1/books') return json(res,200,await search.books(p.q||'',searchOptions(p)),cors);
    if (req.method==='GET' && url.pathname==='/v1/places') return json(res,200,await search.places(p.q||'',searchOptions(p)),cors);
    if (req.method==='GET' && url.pathname==='/v1/maps') return json(res,200,await search.maps(p.q||'',searchOptions(p)),cors);
    if (req.method==='GET' && url.pathname==='/v1/images') return json(res,200,await search.images(p.q||'',searchOptions(p)),cors);
    if (req.method==='GET' && url.pathname==='/v1/query/understand')return json(res,200,understandQuery(p.q||'',{country:p.country,language:p.language}),cors);
    if (req.method==='GET' && url.pathname==='/v1/answers')return json(res,200,{query:p.q||'',quickAnswer:quickAnswer(p.q||''),queryAnalysis:understandQuery(p.q||'')},cors);
    if (req.method==='GET' && url.pathname==='/v1/suggest') return json(res,200,{query:p.q||'',suggestions:search.suggest(p.q||'',p.limit)},cors);
    if(req.method==='POST'&&url.pathname==='/v1/reports'){
      const key=req.socket.remoteAddress||'unknown',time=Date.now();let entry=reportRequests.get(key);
      if(!entry||time-entry.time>=60000){entry={time,count:0};reportRequests.set(key,entry);}
      if(++entry.count>8)return json(res,429,{error:'rate_limited',message:'Please wait before submitting another report.'},{...cors,'retry-after':'60'});
      const body=await readJson(req,20000);return json(res,201,reports.submit(body),cors);
    }
    if (req.method==='POST' && url.pathname==='/v1/nova/retrieve') {
      const body=await readJson(req); return json(res,200,await search.retrieveForNova(body.query||'',{...searchOptions(body),topK:body.topK,maxChars:body.maxChars,logQuery:false,incognito:true}),cors);
    }

    if(req.method==='GET'&&url.pathname==='/v1/private/search'){
      if(!config.privateSearchKey)return json(res,503,{error:'private_search_not_configured'},cors);
      if(!keyMatches(req,config.privateSearchKey))return json(res,401,{error:'unauthorized'},cors);
      const ownerId=String(req.headers['x-bazaara-owner-id']||''),tenantId=String(req.headers['x-bazaara-tenant-id']||'');
      if(!ownerId||!tenantId||ownerId.length>200||tenantId.length>200)return json(res,400,{error:'trusted_identity_required'},cors);
      return json(res,200,await search.search(p.q||'',{...searchOptions(p),privateScope:{ownerId,tenantId},incognito:true,logQuery:false}),cors);
    }

    if(url.pathname.startsWith('/v1/webmaster/')){
      if(!config.webmasterKey)return json(res,503,{error:'webmaster_not_configured'},cors);
      if(!keyMatches(req,config.webmasterKey))return json(res,401,{error:'unauthorized'},cors);
      const ownerId=String(req.headers['x-bazaara-owner-id']||'');
      if(!ownerId||ownerId.length>200)return json(res,400,{error:'trusted_identity_required'},cors);
      if(req.method==='GET'&&url.pathname==='/v1/webmaster/properties')return json(res,200,{properties:webmaster.list(ownerId)},cors);
      if(req.method==='GET'&&url.pathname==='/v1/webmaster/inspect')return json(res,200,webmaster.inspect(ownerId,p.propertyId,p.url),cors);
      if(req.method==='GET'&&url.pathname==='/v1/webmaster/removals')return json(res,200,{requests:webmaster.removals(ownerId)},cors);
      if(req.method==='POST'){
        const body=await readJson(req,20000);
        if(url.pathname==='/v1/webmaster/properties')return json(res,201,webmaster.register(ownerId,body.domain),cors);
        if(url.pathname==='/v1/webmaster/verify')return json(res,200,await webmaster.verify(ownerId,body.propertyId,body.method),cors);
        if(url.pathname==='/v1/webmaster/recrawl')return json(res,202,webmaster.recrawl(ownerId,body.propertyId,body.url),cors);
        if(url.pathname==='/v1/webmaster/sitemaps')return json(res,202,await webmaster.sitemap(ownerId,body.propertyId,body.url),cors);
        if(url.pathname==='/v1/webmaster/removals')return json(res,201,webmaster.removal(ownerId,body),cors);
      }
    }

    if (url.pathname.startsWith('/v1/admin/')) {
      if (!admin(req)) return json(res,401,{error:'unauthorized'},cors);
      if(req.method==='GET'&&url.pathname==='/v1/admin/reports')return json(res,200,{reports:reports.list({status:p.status,limit:p.limit}),retentionDays:reports.retentionDays},cors);
      if(req.method==='POST'&&url.pathname==='/v1/admin/reports/review'){const body=await readJson(req,10000);return json(res,200,reports.review(body.reportId,body),cors);}
      if(req.method==='POST'&&url.pathname==='/v1/admin/removals/review'){const body=await readJson(req);return json(res,200,webmaster.review(body.id,body.status),cors);}
      if(req.method==='POST'&&url.pathname==='/v1/admin/telemetry/delete'){db.db.prepare('DELETE FROM query_log').run();return json(res,200,{deleted:true},cors);}
      if (req.method==='POST' && url.pathname==='/v1/admin/seed') {
        const body=await readJson(req); const urls=Array.isArray(body.urls)?body.urls:body.url?[body.url]:[];
        return json(res,200,{accepted:await crawler.seed(urls,{priority:Number(body.priority)||10,discoverSitemaps:body.discoverSitemaps!==false})},cors);
      }
      if (req.method==='POST' && url.pathname==='/v1/admin/crawl') {
        const body=await readJson(req); return json(res,200,await crawler.crawlBatch(Math.min(100,Number(body.limit)||config.batchSize)),cors);
      }
      if (req.method==='POST' && url.pathname==='/v1/admin/refresh') {
        const body=await readJson(req); const urls=db.requeueDocuments(Number(body.limit)||1000);
        return json(res,200,{accepted:urls.length,urls},cors);
      }
      if (req.method==='POST' && url.pathname==='/v1/admin/pagerank') return json(res,200,recomputePageRank(db,{}),cors);
      if (req.method==='POST' && url.pathname==='/v1/admin/index') {
        const body=await readJson(req,5_000_000); const u=normalizeUrl(body.url);
        if (!u) return json(res,400,{error:'invalid_url'},cors);
        const text=String(body.body||'').slice(0,500_000), title=String(body.title||'').slice(0,500), description=String(body.description||'').slice(0,2000);
        const doc={url:u,canonical_url:normalizeUrl(body.canonicalUrl||u)||u,domain:new URL(u).hostname,title,description,body:text,language:String(body.language||''),content_type:'text/html',status_code:200,content_hash:(await import('./util.mjs')).sha256(`${title}\n${text}`),published_at:body.publishedAt||null,fetched_at:new Date().toISOString(),word_count:text.split(/\s+/).filter(Boolean).length,indexable:body.indexable!==false,is_news:!!body.isNews,is_video:!!body.isVideo,is_product:!!body.isProduct,is_book:!!body.isBook,quality_score:Number(body.qualityScore)||0.5,freshness_score:0.5,links:Array.isArray(body.links)?body.links.map(x=>({url:normalizeUrl(typeof x==='string'?x:x.url,u),anchor:typeof x==='string'?'':x.anchor||'',rel:typeof x==='string'?'':x.rel||''})).filter(x=>x.url):[],images:Array.isArray(body.images)?body.images.map(x=>({url:normalizeUrl(typeof x==='string'?x:x.url,u),alt:typeof x==='string'?'':x.alt||'',title:typeof x==='string'?'':x.title||''})).filter(x=>x.url):[]};
        doc.policy={visibility:body.visibility||'public',ownerId:body.ownerId,tenantId:body.tenantId,safety:body.safety,spamScore:body.spamScore,author:body.author,structuredData:Array.isArray(body.structuredData)?body.structuredData:[]};
        if(body.contentType)doc.content_type=String(body.contentType).slice(0,100);
        if(Array.isArray(body.images))doc.images=doc.images.map((image,i)=>({...image,width:Number(body.images[i]?.width)||null,height:Number(body.images[i]?.height)||null,visualSafety:body.images[i]?.visualSafety||body.images[i]?.safety,license:body.images[i]?.license}));
        return json(res,200,await indexer.indexDocument(doc),cors);
      }
    }

    return json(res,404,{error:'not_found'},cors);
  } catch (error) {
    console.error(error);
    const status=error.statusCode||500;
    return json(res,status,{error:status===500?'internal_error':'invalid_request',message:status===500?'Search could not complete. Please try again.':String(error.message||error)},cors);
  }
});

server.listen(config.port,config.host,()=>{
  console.log(`BAZAARA Search Engine listening on http://${config.host}:${config.port}`);
  console.log('Owned index:',config.dbPath);
  if (config.adminKey==='change-me-before-exposing-the-service') console.warn('WARNING: default admin key in use; keep service bound to localhost until changed.');
});

let timer=null;
if (config.autoCrawl) {
  timer=setInterval(()=>crawler.crawlBatch(config.batchSize).catch(e=>console.error('[BazBot]',e)),config.intervalMs);
  timer.unref?.();
}

function shutdown(signal) {
  console.log(`\n${signal}: shutting down BAZAARA Search Engine`);
  if (timer) clearInterval(timer);
  server.close(()=>{db.close();process.exit(0);});
  setTimeout(()=>process.exit(1),5000).unref();
}
process.on('SIGINT',()=>shutdown('SIGINT'));
process.on('SIGTERM',()=>shutdown('SIGTERM'));
