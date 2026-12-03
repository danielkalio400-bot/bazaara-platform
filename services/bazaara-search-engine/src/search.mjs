import { clamp, normalizeQuery, searchTerms, snippet, tokenize } from './util.mjs';
import { cosine, hashEmbedding } from './embeddings.mjs';
import { matchesOperators, parseQuery, semanticToken, understandQuery } from './query.mjs';
import { eligibleDocument, safeSuggestion } from './safety.mjs';
import { quickAnswer } from './answers.mjs';
import { extractPlace } from './documents.mjs';

function lexicalNorm(raw) { return 1-Math.exp(-Math.max(0,raw)*10); }
function safeVector(json) { try { const x=JSON.parse(json); return Array.isArray(x)?x:null; } catch { return null; } }
function structured(row) { try{return JSON.parse(row.structured_json||'[]');}catch{return [];} }
const DOCUMENT_FIELDS=`d.*,p.visibility,p.owner_id,p.tenant_id,p.safety,p.spam_score,p.author,p.structured_json,s.provenance_json,e.vector_json,e.provider embedding_provider,e.model embedding_model,
  (SELECT url FROM images i WHERE i.document_id=d.id AND lower(i.url) NOT LIKE '%.svg%' AND lower(i.url) NOT LIKE '%privacy%' AND lower(i.url) NOT LIKE '%favicon%' AND lower(i.url) NOT LIKE '%sprite%' ORDER BY CASE WHEN COALESCE(i.width,0)>=300 OR COALESCE(i.height,0)>=200 THEN 0 ELSE 1 END,i.id LIMIT 1) thumbnail`;
const JOINS=`LEFT JOIN document_policy p ON p.document_id=d.id LEFT JOIN document_sources s ON s.document_id=d.id LEFT JOIN document_embeddings e ON e.document_id=d.id`;
function provenance(row){try{return JSON.parse(row.provenance_json||'null')||{method:'legacy-index',sourceUrl:row.url,contentHash:row.content_hash};}catch{return {method:'legacy-index',sourceUrl:row.url};}}

export class SearchEngine {
  constructor(db,embeddings,config) { this.db=db; this.embeddings=embeddings; this.config=config; }

  async search(query,options={}) {
    const {site=null,freshnessDays=null,filetype=null,after=null,before=null,language=null,country=null,sort='relevance',privateScope=null}=options;
    const type=options.type||options.category||'web';
    const safe=['off','moderate','strict'].includes(options.safe)?options.safe:'moderate';
    const parsed=parseQuery(query),q=parsed.normalized;
    const count=clamp(Number(options.count)||this.config.pageSize||10,1,this.config.maxPageSize||50);
    const page=clamp(Math.floor(Number(options.page)||1),1,100);
    const retrievedAt=new Date().toISOString();
    const queryAnalysis=understandQuery(query,{country,language});
    const answer=privateScope?null:quickAnswer(parsed.text||q);
    const contextual={shopping:['shopping','web','images'],news:['news','web'],places:['places','maps','web'],knowledge:['nova','web'],instructional:['nova','web'],weather:['weather','web'],private:['private','ecosystem']}[queryAnalysis.intent]||['web'];
    const metadata={source:'bazaara_index',retrievedAt,queryAnalysis,queryUnderstanding:queryAnalysis,quickAnswer:answer,modules:{quickAnswer:answer,contextual},countryFilterSupported:false,warnings:country?['The owned index does not currently have verified country metadata; country was not used as a result filter.']:[],safe,scope:privateScope?'private':'public',totalRelation:'eq'};
    if(!q)return {query:q,page,count,total:0,results:[],web:{results:[]},relatedQueries:[],...metadata};
    const candidateLimit=Math.min(1000,Math.max(100,page*count*5));
    const where=['d.indexable=1'],args=[];
    if(privateScope){where.push("p.visibility='private' AND p.owner_id=? AND p.tenant_id=?");args.push(privateScope.ownerId,privateScope.tenantId);}
    else where.push("COALESCE(p.visibility,'public')<>'private'");
    const flags={news:'is_news',videos:'is_video',shopping:'is_product',books:'is_book'};
    if(flags[type])where.push(`d.${flags[type]}=1`);
    if(type==='ecosystem')where.push("p.visibility='ecosystem'");
    if(freshnessDays && Number(freshnessDays)>0){where.push('d.fetched_at>=?');args.push(new Date(Date.now()-Number(freshnessDays)*86400000).toISOString());}
    const fts=parsed.expandedTerms.length?parsed.expandedTerms.map(t=>`"${t.replace(/"/g,'""')}"`).join(' OR '):null;
    let rows=fts?this.db.db.prepare(`SELECT ${DOCUMENT_FIELDS},bm25(documents_fts,6.0,2.5,1.0) fts_score FROM documents_fts JOIN documents d ON d.id=documents_fts.rowid ${JOINS} WHERE documents_fts MATCH ? AND ${where.join(' AND ')} ORDER BY fts_score LIMIT ?`).all(fts,...args,candidateLimit):this.db.db.prepare(`SELECT ${DOCUMENT_FIELDS},0 fts_score FROM documents d ${JOINS} WHERE ${where.join(' AND ')} ORDER BY d.indexed_at DESC LIMIT ?`).all(...args,candidateLimit);
    const preFiltered=(row)=>eligibleDocument(row,{safe,privateScope})&&matchesOperators(row,parsed,{site,filetype,after,before,language})&&(!['places','maps'].includes(type)||!!extractPlace(structured(row)));
    rows=rows.filter(preFiltered);
    let qEmbedding=null;
    if(this.config.semantic && parsed.terms.length){
      qEmbedding=privateScope?{provider:'bazaara-local',model:'feature-hash-concepts-v2',vector:hashEmbedding(parsed.text)}:await this.embeddings.embed(parsed.text);
      // Bounded local vector retrieval permits semantic candidates absent from
      // lexical matches. This is an exact local scan, not a distributed ANN index.
      const vectorLimit=clamp(Number(this.config.semanticCandidateLimit)||5000,100,20000);
      const seen=new Set(rows.map(r=>r.id));
      // Scan only identifiers and embeddings first. Fetching every body and
      // thumbnail before similarity filtering can stall large local indexes.
      const vectors=this.db.db.prepare(`SELECT d.id,e.vector_json FROM documents d LEFT JOIN document_policy p ON p.document_id=d.id JOIN document_embeddings e ON e.document_id=d.id WHERE ${where.join(' AND ')} AND e.provider=? AND e.model=? ORDER BY d.indexed_at DESC LIMIT ?`).all(...args,qEmbedding.provider,qEmbedding.model,vectorLimit);
      const candidateById=this.db.db.prepare(`SELECT ${DOCUMENT_FIELDS},0 fts_score FROM documents d ${JOINS} WHERE d.id=?`);
      for(const vector of vectors){
        if(seen.has(vector.id))continue;
        const similarity=cosine(qEmbedding.vector,safeVector(vector.vector_json));
        if(similarity<.35)continue;
        const row=candidateById.get(vector.id);
        if(row&&preFiltered(row)){rows.push({...row,semantic_candidate:true});seen.add(row.id);}
      }
      metadata.semantic={provider:qEmbedding.provider,model:qEmbedding.model,candidateLimit:vectorLimit,method:qEmbedding.provider==='ollama'?'model-embedding':'feature-hash-with-explicit-concepts'};
    }
    const terms=parsed.terms,conceptTerms=terms.map(semanticToken);
    const exact=parsed.text.toLowerCase();
    const scored=rows.map(row=>{
      const documentText=`${row.title||''} ${row.description||''} ${row.body||''} ${row.url||''}`;
      const tokens=tokenize(documentText);
      for(const term of terms)if(Array.from(term).length===1&&/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(term)&&documentText.includes(term))tokens.push(term);
      const haystack=new Set(tokens),concepts=new Set(tokens.map(semanticToken));
      const titleTokens=new Set(tokenize(row.title||'').map(semanticToken));
      const matches=conceptTerms.filter(t=>concepts.has(t)).length;
      const minimum=terms.length<=1?1:terms.length===2?2:Math.max(2,Math.ceil(terms.length*.5));
      const coverage=terms.length?matches/terms.length:1;
      const compatible=qEmbedding && row.embedding_model===qEmbedding.model && row.embedding_provider===qEmbedding.provider;
      const sem=compatible?Math.max(0,cosine(qEmbedding.vector,safeVector(row.vector_json))):0;
      // Only a configured learned embedding model can qualify an entirely
      // lexical-free candidate. Hash collisions alone cannot invent relevance.
      const grounded=!terms.length||parsed.operators.hasOr||matches>=minimum||(qEmbedding?.provider==='ollama'&&sem>=.6);
      const symbolsValid=terms.filter(t=>/[+$€£₦¥#]/.test(t)).every(t=>haystack.has(t));
      const overlap=terms.length?conceptTerms.filter(t=>titleTokens.has(t)).length/terms.length:0;
      const exactBoost=exact&&(row.title||'').toLowerCase().includes(exact)?1:exact&&(row.body||'').toLowerCase().includes(exact)?.35:0;
      const freshness=queryAnalysis.freshness?Number(row.freshness_score||0):0;
      const score=lexicalNorm(-Number(row.fts_score||0))*.35+sem*.15+overlap*.15+coverage*.16+exactBoost*.08+Math.tanh(Number(row.pagerank||0)/2)*.05+freshness*.03+Number(row.quality_score||0)*.03-Number(row.spam_score||0)*.25;
      return {...row,score,grounded:grounded&&symbolsValid};
    }).filter(row=>row.grounded);
    scored.sort(sort==='date'?(a,b)=>Date.parse(b.published_at||b.fetched_at)-Date.parse(a.published_at||a.fetched_at):(a,b)=>b.score-a.score);
    // A modest repeated-domain penalty improves diversity without deleting
    // otherwise useful pages. The sort=date order is preserved.
    if(sort!=='date'){
      // A bounded score adjustment makes close-quality sources from another
      // host more visible while retaining all eligible matches.
      const domains=new Map();for(const row of scored){const n=domains.get(row.domain)||0;row.score-=Math.min(.18,n*.045);domains.set(row.domain,n+1);}scored.sort((a,b)=>b.score-a.score);
    }
    const results=scored.slice((page-1)*count,page*count).map(row=>({
      id:row.id,title:row.title||row.url,url:row.url,displayUrl:row.domain,publisher:row.domain,description:row.description||'',snippet:snippet(row.body||row.description,terms,240),score:Number(row.score.toFixed(6)),source:'bazaara_index',retrievedAt,retrieved_at:retrievedAt,crawledAt:row.fetched_at,indexedAt:row.indexed_at,publishedAt:row.published_at,language:row.language||null,isNews:!!row.is_news,isVideo:!!row.is_video,isProduct:!!row.is_product,isBook:!!row.is_book,thumbnail:row.thumbnail||null,author:row.author||null,structuredData:structured(row),provenance:provenance(row),...(['places','maps'].includes(type)?{place:extractPlace(structured(row))}:{}),safety:row.safety||'unknown',safetyClassified:!!row.safety&&row.safety!=='unknown',scope:row.visibility||'public'
    }));
    if(this.config.queryLogging && options.logQuery===true && options.incognito!==true && !privateScope){this.db.logQuery(String(query).slice(0,2000),results.length);this.db.pruneQueryLog(this.config.queryRetentionDays||7);}
    if(safe==='strict')metadata.warnings.push('Strict SafeSearch excludes unclassified sources and shows only sources labeled safe.');
    else if(safe==='moderate'&&results.some(row=>!row.safetyClassified))metadata.warnings.push('Some sources have not been safety classified; Moderate SafeSearch cannot guarantee their content.');
    const didYouMean=privateScope||results.length||answer?null:this.didYouMean(parsed.text);
    return {query:q,page,count,total:scored.length,results,web:{results},didYouMean,correctedQuery:didYouMean?{query:didYouMean,originalQuery:String(query)}:null,relatedQueries:privateScope?[]:this.suggest(parsed.terms[0]||parsed.text,6).map(x=>x.value).filter(x=>normalizeQuery(x)!==q),...metadata,totalRelation:rows.length>=candidateLimit?'gte':'eq',safetyCoverage:{method:'local-rules-and-supplied-classifications',unclassifiedResults:results.filter(x=>!x.safetyClassified).length}};
  }

  suggest(prefix,limit=10) {
    const p=normalizeQuery(prefix);if(!p||p.length>180)return [];
    const escaped=p.replace(/[\\%_]/g,'\\$&');
    const rows=this.db.db.prepare(`SELECT value,weight,source FROM suggestions s WHERE s.normalized LIKE ? ESCAPE '\\' AND s.source<>'query' AND (s.source='curated' OR EXISTS(SELECT 1 FROM documents d LEFT JOIN document_policy p ON p.document_id=d.id WHERE d.indexable=1 AND COALESCE(p.visibility,'public')<>'private' AND COALESCE(p.safety,'unknown') NOT IN ('explicit','suspicious','malware','phishing','deceptive') AND (lower(d.title)=s.normalized OR lower(d.domain)=s.normalized OR lower(d.title) LIKE '%'||s.normalized||'%'))) ORDER BY weight DESC,LENGTH(value) LIMIT ?`).all(`${escaped}%`,clamp(Number(limit)||10,1,20)*4);
    return rows.filter(x=>safeSuggestion(x.value)).slice(0,clamp(Number(limit)||10,1,20));
  }

  didYouMean(query) {
    const q=normalizeQuery(query);if(q.length<3||q.length>180)return null;
    const candidates=this.suggest(q.slice(0,1),20);let best=null,bestD=Infinity;
    for(const candidate of candidates){const value=normalizeQuery(candidate.value);if(value===q)continue;const d=levenshtein(q,value);if(d<bestD){bestD=d;best=candidate.value;}}
    return bestD<=Math.max(1,Math.floor(q.length*.25))?best:null;
  }
  async news(query,opts={}) { return this.search(query,{...opts,type:'news'}); }
  async videos(query,opts={}) { return this.search(query,{...opts,type:'videos'}); }
  async shopping(query,opts={}) { return this.search(query,{...opts,type:'shopping'}); }
  async books(query,opts={}) { return this.search(query,{...opts,type:'books'}); }
  async places(query,opts={}) { return this.search(query,{...opts,type:'places'}); }
  async maps(query,opts={}) { return this.search(query,{...opts,type:'maps'}); }

  async images(query,options={}) {
    const count=clamp(Number(options.count)||30,1,100);
    const search=await this.search(query,{...options,type:'web',count:50,page:1});
    const byId=new Map(search.results.map(row=>[row.id,row]));
    if(!byId.size)return {...search,results:[],web:undefined,safetyCoverage:{method:'source-page-policy-and-supplied-image-labels',strictRequiresKnownSafe:true,trainedImageClassifier:false,unclassifiedResults:0}};
    const placeholders=[...byId.keys()].map(()=>'?').join(',');
    let rows=this.db.db.prepare(`SELECT i.*,ip.safety image_safety,ip.license FROM images i LEFT JOIN image_policy ip ON ip.image_id=i.id WHERE i.document_id IN (${placeholders})`).all(...byId.keys());
    rows=rows.filter(row=>{
      const imageSafety=row.image_safety||'unknown',safe=search.safe;
      if(['malware','phishing','deceptive'].includes(imageSafety))return false;
      if(safe==='strict'&&imageSafety!=='safe')return false;
      if(safe!=='off'&&imageSafety==='explicit')return false;
      if(options.imageOrientation==='landscape' && !(row.width>row.height))return false;
      if(options.imageOrientation==='portrait' && !(row.height>row.width))return false;
      if(options.imageOrientation==='square' && !(row.width&&row.width===row.height))return false;
      if(options.imageSize==='large' && !(row.width>=1000||row.height>=1000))return false;
      if(options.imageSize==='medium' && !(row.width>=300&&row.width<1000))return false;
      if(options.imageSize==='small' && !(row.width>0&&row.width<300))return false;
      if(['jpg','png','webp','gif'].includes(options.imageType) && !new URL(row.url).pathname.toLowerCase().endsWith(`.${options.imageType}`) && !(options.imageType==='jpg'&&/\.jpeg$/i.test(new URL(row.url).pathname)))return false;
      return true;
    });
    rows.sort((a,b)=>byId.get(b.document_id).score-byId.get(a.document_id).score);
    const results=rows.slice(0,count).map(row=>{const doc=byId.get(row.document_id);return {id:row.id,url:row.url,imageUrl:row.url,alt:row.alt,title:row.title||row.alt||doc.title,width:row.width,height:row.height,pageUrl:doc.url,pageTitle:doc.title,domain:doc.publisher,source:'bazaara_index',retrievedAt:search.retrievedAt,retrieved_at:search.retrievedAt,publishedAt:doc.publishedAt,safety:row.image_safety||'unknown',safetyClassified:!!row.image_safety&&row.image_safety!=='unknown',safetyBasis:row.image_safety&&row.image_safety!=='unknown'?'supplied-image-label':'source-page-only',license:row.license||null};});
    const unclassified=results.filter(row=>!row.safetyClassified).length;
    return {...search,results,web:undefined,total:rows.length,safetyCoverage:{method:'source-page-policy-and-supplied-image-labels; trained image classifier not configured',unclassifiedResults:unclassified,strictRequiresKnownSafe:true},warnings:[...search.warnings,...(unclassified?['Some images have not been visually classified; Moderate SafeSearch cannot guarantee their content.']:[]),...(options.imageLicense&&options.imageLicense!=='any'?['Verified licensing classification is not available; no license filter was applied.']:[]),...(['photo','clipart','transparent'].includes(options.imageType)?['Visual image type classification is not configured; no visual type filter was applied.']:[])]};
  }

  async retrieveForNova(query,{topK=8,maxChars=1800,...options}={}) {
    const r=await this.search(query,{...options,count:clamp(Number(topK)||8,1,20)});
    const chars=clamp(Number(maxChars)||1800,200,5000);
    const evidence=r.results.map((result,index)=>{
      const doc=this.db.db.prepare('SELECT body FROM documents WHERE id=?').get(result.id);
      const passage=snippet(doc?.body||result.description,searchTerms(query),chars);
      return {title:result.title,url:result.url,snippet:result.snippet,content:passage,supportingPassage:passage,supporting_passage:passage,citationNumber:index+1,citation_number:index+1,publisher:result.publisher,score:result.score,source:result.source,publishedAt:result.publishedAt,retrievedAt:result.retrievedAt,retrieved_at:result.retrievedAt};
    });
    return {query:r.query,evidence,queryAnalysis:r.queryAnalysis,retrievedAt:r.retrievedAt};
  }
}

export function levenshtein(a,b) {
  const prev=Array.from({length:b.length+1},(_,i)=>i),cur=new Array(b.length+1);
  for(let i=1;i<=a.length;i++){cur[0]=i;for(let j=1;j<=b.length;j++)cur[j]=Math.min(cur[j-1]+1,prev[j]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));for(let j=0;j<=b.length;j++)prev[j]=cur[j];}
  return prev[b.length];
}
