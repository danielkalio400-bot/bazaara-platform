import zlib from 'node:zlib';
import { loadRobots, robotsPolicy, extractSitemapUrls } from './robots.mjs';
import { fetchPage } from './renderer.mjs';
import { parseHtml } from './parser.mjs';
import { fetchLimited, normalizeUrl, nowIso, sleep } from './util.mjs';
import { extractDocument } from './documents.mjs';

export class BazCrawler {
  constructor(db,indexer,config) {
    this.db=db; this.indexer=indexer; this.config=config;
    this.hostReadyAt=new Map(); this.running=false;
  }

  hostAllowed(host) {
    const explicit=this.config.crawlAllowedHosts||[];
    if(explicit.length)return explicit.includes(host);
    return !!this.db.db.prepare("SELECT value FROM metadata WHERE key=?").get(`crawl_host:${host}`)||!!this.db.db.prepare("SELECT id FROM crawl_queue WHERE domain=? AND depth=0 AND discovered_from IS NULL LIMIT 1").get(host);
  }

  enqueueBounded(url,options={}) {
    const host=new URL(url).hostname;if(!this.hostAllowed(host))return false;
    if(this.db.db.prepare("SELECT d.id FROM documents d JOIN document_policy p ON p.document_id=d.id WHERE d.url=? AND p.visibility='private'").get(url))return false;
    const existing=this.db.db.prepare('SELECT id FROM crawl_queue WHERE url=?').get(url);
    if(!existing){
      const hostCount=this.db.db.prepare('SELECT COUNT(*) n FROM crawl_queue WHERE domain=?').get(host).n;
      const pending=this.db.db.prepare("SELECT COUNT(*) n FROM crawl_queue WHERE status IN ('pending','processing')").get().n;
      if(hostCount>=Math.max(1,Number(this.config.maxPagesPerHost)||1000)||pending>=Math.max(1,Number(this.config.maxFrontierPending)||10000))return false;
    }
    this.db.enqueue(url,options);return true;
  }

  async seed(urls, {priority=10, discoverSitemaps=true}={}) {
    const accepted=[];
    for (const raw of urls) {
      const u=normalizeUrl(raw); if (!u) continue;
      const host=new URL(u).hostname;
      if(this.config.crawlAllowedHosts?.length&&!this.config.crawlAllowedHosts.includes(host))continue;
      this.db.db.prepare('INSERT INTO metadata(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(`crawl_host:${host}`,nowIso());
      if(this.enqueueBounded(u,{depth:0,priority,revisit:true}))accepted.push(u);
    }
    if (discoverSitemaps) {
      for (const u of accepted.slice(0,25)) {
        try { await this.discoverSitemaps(u); } catch {}
      }
    }
    return accepted;
  }

  async discoverSitemaps(seedUrl,submittedSitemap=null) {
    const robots=await loadRobots(this.db,seedUrl,this.config);
    const policy=robotsPolicy(robots,this.config.userAgent,seedUrl);
    const u=new URL(seedUrl);
    const pending=(submittedSitemap?[submittedSitemap]:[...policy.sitemaps,`${u.protocol}//${u.host}/sitemap.xml`])
      .map(x=>normalizeUrl(x,seedUrl)).filter(url=>url&&new URL(url).hostname===u.hostname).map(url=>({url,level:0}));
    const seen=new Set(); let accepted=0;
    while (pending.length && accepted < this.config.maxUrlsPerSeed) {
      const item=pending.shift();
      if (!item || seen.has(item.url)) continue; seen.add(item.url);
      try {
        const {response,bytes}=await fetchLimited(item.url,{userAgent:this.config.userAgent,timeoutMs:this.config.requestTimeoutMs,maxBytes:10_000_000,allowPrivate:this.config.allowPrivateNetwork,validateUrl:target=>{if(new URL(target).hostname!==u.hostname)throw new Error('Sitemap redirect outside submitted host');}});
        if (!response.ok) continue;
        let data=bytes;
        if (/\.gz(?:$|\?)/i.test(item.url)) data=zlib.gunzipSync(bytes,{maxOutputLength:10_000_000});
        const urls=extractSitemapUrls(data.toString('utf8'),item.url);
        for (const x of urls) {
          if (accepted>=this.config.maxUrlsPerSeed) break;
          if(new URL(x).hostname!==u.hostname)continue;
          const looksMap=/sitemap/i.test(x) && /\.xml(?:\.gz)?(?:$|\?)/i.test(x);
          if (looksMap && item.level < 2) { pending.push({url:x,level:item.level+1}); continue; }
          if(this.enqueueBounded(x,{depth:0,priority:5,discoveredFrom:item.url}))accepted++;
        }
      } catch {}
    }
    return accepted;
  }

  async waitForHost(host,delayMs) {
    const ready=this.hostReadyAt.get(host) ?? 0;
    if (ready>Date.now()) await sleep(ready-Date.now());
    this.hostReadyAt.set(host,Date.now()+delayMs);
  }

  async crawlOne(item) {
    const url=item.url, host=item.domain;
    try {
      if(!this.hostAllowed(host)){this.db.queueDone(item.id);return {url,status:'outside_crawl_scope'};}
      if(this.db.db.prepare("SELECT d.id FROM documents d JOIN document_policy p ON p.document_id=d.id WHERE d.url=? AND p.visibility='private'").get(url)){this.db.queueDone(item.id);return {url,status:'private_scope_excluded'};}
      const robots=await loadRobots(this.db,url,this.config);
      const policy=robotsPolicy(robots,this.config.userAgent,url);
      if (!policy.allowed) { this.db.excludeUrl(url);this.db.queueDone(item.id); return {url,status:'robots_blocked'}; }
      const delay=Math.max(this.config.defaultCrawlDelayMs,policy.crawlDelayMs ?? 0);
      await this.waitForHost(host,delay);
      const validator=this.db.db.prepare('SELECT * FROM crawl_validators WHERE url=?').get(url);
      const headers={};if(validator?.etag)headers['if-none-match']=validator.etag;if(validator?.last_modified)headers['if-modified-since']=validator.last_modified;
      const fetched=await fetchPage(url,this.config,{headers,validateUrl:async target=>{
        if(!this.hostAllowed(new URL(target).hostname))throw new Error('Redirect target outside configured crawl scope');
        const targetRobots=await loadRobots(this.db,target,this.config);
        if(!robotsPolicy(targetRobots,this.config.userAgent,target).allowed)throw new Error('Redirect target disallowed by robots.txt');
      }});
      const checkedAt=nowIso();
      if(fetched.response.status===304){
        this.db.db.prepare('UPDATE documents SET fetched_at=? WHERE url=?').run(checkedAt,url);
        this.db.db.prepare('UPDATE crawl_validators SET checked_at=? WHERE url=?').run(checkedAt,url);
        this.db.queueDone(item.id);return {url,status:'unchanged'};
      }
      if([404,410,401,403].includes(fetched.response.status)){
        this.db.excludeUrl(url);this.db.queueDone(item.id);return {url,status:'removed',statusCode:fetched.response.status};
      }
      if(fetched.response.status===429||fetched.response.status>=500)throw new Error(`Retryable HTTP ${fetched.response.status}`);
      const contentType=(fetched.response.headers.get('content-type')||'').toLowerCase();
      const format=contentType.includes('text/html')||contentType.includes('application/xhtml+xml')?'html':contentType.includes('application/pdf')?'pdf':contentType.includes('text/markdown')?'markdown':contentType.includes('text/plain')?'text':null;
      if (!format) {
        this.db.excludeUrl(url);
        this.db.db.prepare('INSERT INTO fetch_log(url,status_code,duration_ms,bytes,rendered,error,created_at) VALUES(?,?,?,?,?,?,?)').run(url,fetched.response.status,fetched.durationMs,fetched.bytes,fetched.rendered?1:0,'unsupported_content_type',nowIso());
        this.db.queueDone(item.id); return {url,status:'skipped',contentType};
      }
      const finalUrl=normalizeUrl(fetched.finalUrl) ?? url;
      if(/\bprivate\b/i.test(fetched.response.headers.get('cache-control')||'')){this.db.excludeUrl(url);this.db.excludeUrl(finalUrl);this.db.queueDone(item.id);return {url,status:'private_cache_excluded'};}
      const doc=format==='html'?parseHtml(fetched.html,finalUrl,fetched.response.status,contentType):await extractDocument(fetched.rawBytes,finalUrl,{format,pdfExtractor:this.config.pdfExtractor});
      doc.provenance={method:'robots-crawl',sourceUrl:finalUrl,license:null,attribution:null,importedAt:null,contentHash:doc.content_hash,format};
      const robotsHeader=(fetched.response.headers.get('x-robots-tag')||'').toLowerCase();
      if(/\b(?:noindex|none)\b/.test(robotsHeader))doc.indexable=false;
      if(/\b(?:nofollow|none)\b/.test(robotsHeader))doc.follow_links=false;
      const indexed=await this.indexer.indexDocument(doc);
      if(finalUrl!==url)this.db.excludeUrl(url);
      this.db.db.prepare(`INSERT INTO crawl_validators(url,etag,last_modified,checked_at,final_url) VALUES(?,?,?,?,?) ON CONFLICT(url) DO UPDATE SET etag=excluded.etag,last_modified=excluded.last_modified,checked_at=excluded.checked_at,final_url=excluded.final_url`).run(url,fetched.response.headers.get('etag'),fetched.response.headers.get('last-modified'),checkedAt,finalUrl);
      this.db.db.prepare('INSERT INTO fetch_log(url,status_code,duration_ms,bytes,rendered,error,created_at) VALUES(?,?,?,?,?,?,?)').run(url,fetched.response.status,fetched.durationMs,fetched.bytes,fetched.rendered?1:0,null,nowIso());
      this.db.upsertDomain(host,{last_fetch_at:nowIso()});

      if (item.depth < this.config.maxDepth && doc.follow_links!==false) {
        let added=0;
        for (const l of doc.links) {
          if (added>=this.config.maxUrlsPerSeed) break;
          const target=new URL(l.url);
          // Bound crawler traps and avoid binary/download/action URLs.
          if(target.searchParams.size>6||target.href.length>2000||/\/(?:logout|signout|delete|checkout|cart)(?:\/|$)|\.(?:zip|exe|dmg|mp4|mp3|jpg|png|gif|iso)(?:$|\?)/i.test(target.href))continue;
          const pathSegments=target.pathname.split('/').filter(Boolean);
          if(pathSegments.length>20||pathSegments.some((segment,i)=>pathSegments.slice(i+1).filter(x=>x===segment).length>=3))continue;
          const sameHost=target.hostname===host;
          const nofollow=(l.rel||'').toLowerCase().includes('nofollow');
          if (nofollow) continue;
          if(this.enqueueBounded(l.url,{depth:item.depth+1,priority:sameHost?Math.max(1,item.priority-0.5):Math.max(0,item.priority-2),discoveredFrom:finalUrl}))added++;
        }
      }
      this.db.queueDone(item.id);
      return {url,status:'indexed',id:indexed.id,indexable:indexed.indexable,links:doc.links.length,images:doc.images.length};
    } catch (error) {
      this.db.db.prepare('INSERT INTO fetch_log(url,status_code,duration_ms,bytes,rendered,error,created_at) VALUES(?,?,?,?,?,?,?)').run(url,null,null,null,0,String(error.message||error).slice(0,1000),nowIso());
      this.db.queueRetry(item.id,error.message||error,Math.min(3600_000,60_000*Math.max(1,item.attempts+1)));
      return {url,status:'error',error:String(error.message||error)};
    }
  }

  async crawlBatch(limit=this.config.batchSize) {
    if (this.running) return {busy:true,results:[]};
    this.running=true;
    try {
      this.db.scheduleRecrawls(this.config.recrawlDays, Math.max(50,limit*5));
      const items=this.db.reserveQueue(limit);
      const results=[];
      // Sequential by default: safer for a laptop and polite for hosts. Multiple service instances can scale horizontally later.
      for (const item of items) results.push(await this.crawlOne(item));
      return {busy:false,results};
    } finally { this.running=false; }
  }
}
