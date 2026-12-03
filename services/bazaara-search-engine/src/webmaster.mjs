import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import { fetchLimited, normalizeUrl, nowIso } from './util.mjs';
import { robotsPolicy } from './robots.mjs';

const REMOVAL_REASONS=new Set(['site_owner','page_deleted','outdated_cache','copyright','privacy','legal_order','malware']);
export function domainContains(domain,url) {const host=new URL(url).hostname;return host===domain||host.endsWith(`.${domain}`);}
function domainName(value){
  const url=normalizeUrl(String(value).includes('://')?value:`https://${value}`);if(!url)throw new Error('Invalid domain');
  const host=new URL(url).hostname.toLowerCase();if(!host.includes('.')||host.length>253)throw new Error('A public domain is required');return host;
}

export class Webmaster {
  constructor(db,crawler,config){this.db=db;this.crawler=crawler;this.config=config;}
  list(ownerId){return this.db.db.prepare('SELECT id,domain,verified_at,created_at FROM webmaster_properties WHERE owner_id=? ORDER BY created_at DESC').all(ownerId);}
  register(ownerId,domain){
    domain=domainName(domain);
    let property=this.db.db.prepare('SELECT * FROM webmaster_properties WHERE owner_id=? AND domain=?').get(ownerId,domain);
    if(!property){
      property={id:crypto.randomUUID(),domain,verification_token:crypto.randomBytes(24).toString('hex'),created_at:nowIso(),verified_at:null};
      this.db.db.prepare('INSERT INTO webmaster_properties(id,owner_id,domain,verification_token,created_at) VALUES(?,?,?,?,?)').run(property.id,ownerId,domain,property.verification_token,property.created_at);
    }
    return {id:property.id,domain,verifiedAt:property.verified_at,verification:{token:property.verification_token,dns:`bazaara-site-verification=${property.verification_token}`,fileUrl:`https://${domain}/.well-known/bazaara-site-verification.txt`,metaTag:`<meta name="bazaara-site-verification" content="${property.verification_token}">`}};
  }
  property(ownerId,id,{verified=true}={}){
    const property=this.db.db.prepare('SELECT * FROM webmaster_properties WHERE id=? AND owner_id=?').get(id,ownerId);
    if(!property)throw Object.assign(new Error('Property not found'),{statusCode:404});
    if(verified&&!property.verified_at)throw Object.assign(new Error('Verify domain ownership first'),{statusCode:403});return property;
  }
  async verify(ownerId,id,method='dns'){
    const property=this.property(ownerId,id,{verified:false}),marker=`bazaara-site-verification=${property.verification_token}`;
    let valid=false;
    if(method==='dns'){
      try{const records=await dns.resolveTxt(property.domain);valid=records.some(parts=>parts.join('')===marker);}catch{}
    }else if(method==='file'||method==='meta'){
      const target=method==='file'?`https://${property.domain}/.well-known/bazaara-site-verification.txt`:`https://${property.domain}/`;
      const fetched=await fetchLimited(target,{userAgent:this.config.userAgent,timeoutMs:this.config.requestTimeoutMs,maxBytes:method==='file'?4096:500000,validateUrl:url=>{if(!domainContains(property.domain,url))throw new Error('Verification must remain on the registered domain');}});
      const text=fetched.bytes.toString('utf8');
      if(fetched.response.ok){
        if(method==='file')valid=[property.verification_token,marker].includes(text.trim());
        else valid=[...text.matchAll(/<meta\b[^>]*>/gi)].some(match=>/\bname\s*=\s*["']bazaara-site-verification["']/i.test(match[0])&&new RegExp(`\\bcontent\\s*=\\s*["']${property.verification_token}["']`).test(match[0]));
      }
    }else throw Object.assign(new Error('Verification method must be dns, file or meta'),{statusCode:400});
    if(valid)this.db.db.prepare('UPDATE webmaster_properties SET verified_at=? WHERE id=?').run(nowIso(),id);
    return {id,domain:property.domain,verified:valid,method};
  }
  target(ownerId,propertyId,raw){const property=this.property(ownerId,propertyId),url=normalizeUrl(raw);if(!url||!domainContains(property.domain,url))throw Object.assign(new Error('URL must belong to your verified property'),{statusCode:403});return {property,url};}
  inspect(ownerId,propertyId,raw){
    const {property,url}=this.target(ownerId,propertyId,raw);
    const document=this.db.db.prepare("SELECT d.* FROM documents d LEFT JOIN document_policy p ON p.document_id=d.id WHERE (d.url=? OR d.canonical_url=?) AND COALESCE(p.visibility,'public')<>'private' LIMIT 1").get(url,url);
    const queue=this.db.db.prepare('SELECT status,next_fetch_at,last_error,attempts FROM crawl_queue WHERE url=?').get(url);
    const domain=this.db.getDomain(new URL(url).hostname);
    const robots=domain?.robots_fetched_at?robotsPolicy(domain.robots_txt||'',this.config.userAgent,url):null;
    const policy=document?this.db.db.prepare('SELECT structured_json FROM document_policy WHERE document_id=?').get(document.id):null;
    let data=[];try{data=JSON.parse(policy?.structured_json||'[]');}catch{}
    return {url,domain:property.domain,indexed:!!document?.indexable,lastCrawled:document?.fetched_at||null,canonicalUrl:document?.canonical_url||null,robots:robots?{allowed:robots.allowed,checkedAt:domain.robots_fetched_at}:{allowed:null,checkedAt:null},mobileCompatible:null,structuredData:data,queue:queue||null};
  }
  recrawl(ownerId,propertyId,raw){const {url}=this.target(ownerId,propertyId,raw);this.db.enqueue(url,{depth:0,priority:25,revisit:true});return {url,accepted:true,status:'queued',immediateIndexingGuaranteed:false};}
  async sitemap(ownerId,propertyId,raw){const {url}=this.target(ownerId,propertyId,raw);const accepted=await this.crawler.discoverSitemaps(url,url);return {url,accepted};}
  removal(ownerId,{propertyId,url:raw,reason='site_owner',evidence=''}={}){
    if(!REMOVAL_REASONS.has(reason))throw Object.assign(new Error('Unsupported removal reason'),{statusCode:400});
    const {url,property}=this.target(ownerId,propertyId,raw),id=crypto.randomUUID(),time=nowIso();
    const status=['site_owner','page_deleted','outdated_cache'].includes(reason)?'approved':'pending';
    this.db.db.prepare('INSERT INTO removal_requests(id,property_id,requester_id,url,reason,evidence,status,created_at,reviewed_at) VALUES(?,?,?,?,?,?,?,?,?)').run(id,property.id,ownerId,url,reason,String(evidence).slice(0,10000),status,time,status==='approved'?time:null);
    if(status==='approved')this.db.excludeUrl(url);
    return {id,url,reason,status,originalPageDeleted:false};
  }
  removals(ownerId){return this.db.db.prepare('SELECT id,url,reason,status,created_at,reviewed_at FROM removal_requests WHERE requester_id=? ORDER BY created_at DESC LIMIT 100').all(ownerId);}
  review(id,status){
    if(!['approved','rejected'].includes(status))throw Object.assign(new Error('Review status must be approved or rejected'),{statusCode:400});
    const request=this.db.db.prepare('SELECT * FROM removal_requests WHERE id=?').get(id);if(!request)throw Object.assign(new Error('Removal request not found'),{statusCode:404});
    this.db.db.prepare('UPDATE removal_requests SET status=?,reviewed_at=? WHERE id=?').run(status,nowIso(),id);
    if(status==='approved')this.db.excludeUrl(request.url);
    // Rejection never silently republishes content. A fresh policy-respecting
    // crawl is required before a previously removed page can become searchable.
    return {id,status};
  }
}
