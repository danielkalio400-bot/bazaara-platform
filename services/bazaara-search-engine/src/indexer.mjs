import { tokenize } from './util.mjs';
import { classifyDocument } from './safety.mjs';
import { structuredText } from './documents.mjs';
import { hashEmbedding } from './embeddings.mjs';

export class Indexer {
  constructor(db, embeddings, config) { this.db=db; this.embeddings=embeddings; this.config=config; this.sequence=0; }

  async indexDocument(doc) {
    const metadataText=[structuredText(doc.policy?.structuredData||doc.structured_data||[]),...(doc.images||[]).slice(0,100).map(image=>`${image.alt||''} ${image.title||''}`)].join(' ').trim().slice(0,30000);
    if(metadataText&&!doc.body.endsWith(`\n${metadataText}`))doc={...doc,body:`${doc.body}\n${metadataText}`};
    const policy=classifyDocument(doc,doc.policy||doc);
    const existing=this.db.db.prepare('SELECT d.id,COALESCE(p.visibility,\'public\') visibility,p.owner_id,p.tenant_id FROM documents d LEFT JOIN document_policy p ON p.document_id=d.id WHERE d.url=?').get(doc.url);
    if(existing&&(existing.visibility==='private'||policy.visibility==='private')&&(existing.visibility!==policy.visibility||existing.owner_id!==policy.ownerId||existing.tenant_id!==policy.tenantId))throw Object.assign(new Error('This URL belongs to a different index scope; use a distinct authorized content URL'),{statusCode:409});
    const removed=policy.visibility==='private'?null:this.db.db.prepare("SELECT id FROM removal_requests WHERE url IN (?,?) AND status='approved' LIMIT 1").get(doc.url,doc.canonical_url||doc.url);
    if(removed)doc={...doc,indexable:false};
    // Compute any optional model work before opening a write savepoint. Every
    // document and its authorization policy then become visible atomically,
    // including ingestion outside the multi-record corpus transaction.
    const embeddingText=`${doc.title}\n${doc.description}\n${doc.body.slice(0,10000)}`;
    const embedding=doc.indexable&&this.config.semantic?(policy.visibility==='private'?{provider:'bazaara-local',model:'feature-hash-concepts-v2',vector:hashEmbedding(embeddingText)}:await this.embeddings.embed(embeddingText)):null;
    const savepoint=`index_document_${++this.sequence}`;
    this.db.db.exec(`SAVEPOINT ${savepoint}`);
    try {
    const current=this.db.db.prepare('SELECT d.id,COALESCE(p.visibility,\'public\') visibility,p.owner_id,p.tenant_id FROM documents d LEFT JOIN document_policy p ON p.document_id=d.id WHERE d.url=?').get(doc.url);
    if(current&&(current.visibility==='private'||policy.visibility==='private')&&(current.visibility!==policy.visibility||current.owner_id!==policy.ownerId||current.tenant_id!==policy.tenantId))throw Object.assign(new Error('This URL belongs to a different index scope; use a distinct authorized content URL'),{statusCode:409});
    const stored=this.db.upsertDocument(doc,policy);
    this.db.setPolicy(stored.id,policy);
    this.db.setProvenance(stored.id,doc.provenance||{method:'index-submission',sourceUrl:doc.url,license:null,attribution:null,importedAt:null,contentHash:doc.content_hash,format:doc.content_type==='text/html'?'html':null});
    this.db.replaceLinks(stored.id, doc.links ?? []);
    this.db.replaceImages(stored.id, doc.images ?? []);

    if(stored.indexable && policy.visibility!=='private' && !['explicit','suspicious','malware','phishing','deceptive'].includes(policy.safety)){
      this.db.addSuggestion(doc.title, 3, 'title');
      this.db.addSuggestion(doc.domain, 2, 'domain');
      const titleTokens=tokenize(doc.title).filter(x=>x.length>=3).slice(0,12);
      for (const t of new Set(titleTokens)) this.db.addSuggestion(t,1,'term');
    }

    if (stored.indexable && embedding)this.db.setEmbedding(stored.id,embedding);

    const domain=this.db.getDomain(doc.domain) ?? {};
    const pages=Number(this.db.db.prepare('SELECT COUNT(*) count FROM documents WHERE domain=? AND indexable=1').get(doc.domain).count);
    this.db.upsertDomain(doc.domain,{pages_indexed:pages});
    this.db.db.exec(`RELEASE SAVEPOINT ${savepoint}`);
    return stored;
    }catch(error){this.db.db.exec(`ROLLBACK TO SAVEPOINT ${savepoint}`);this.db.db.exec(`RELEASE SAVEPOINT ${savepoint}`);throw error;}
  }
}
