import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { SCHEMA_SQL, SCHEMA_VERSION } from './schema.mjs';
import { lexicalIndexText, nowIso, sha256 } from './util.mjs';
import { safeSuggestion } from './safety.mjs';

export class SearchDb {
  constructor(dbPath) {
    // Opening SQLite with a missing main file can recreate it and replace
    // recovery journals. Preserve orphan journals for deliberate recovery.
    if (dbPath !== ':memory:') {
      const recoveryFiles = [`${dbPath}-wal`, `${dbPath}-shm`].filter(file => fs.existsSync(file));
      if (recoveryFiles.length) {
        let validMain = false;
        let handle;
        try {
          handle = fs.openSync(dbPath, 'r');
          const header = Buffer.alloc(16);
          validMain = fs.fstatSync(handle).size >= 100 && fs.readSync(handle, header, 0, 16, 0) === 16 && header.equals(Buffer.from('SQLite format 3\0'));
        } catch { /* Missing, unreadable or malformed main: preserve journals. */ }
        finally { if (handle !== undefined) fs.closeSync(handle); }
        if (!validMain) {
          throw new Error(`Search database is missing or invalid while SQLite recovery files remain: ${recoveryFiles.join(', ')}. Refusing to create a replacement database. Restore the complete index from a verified backup or choose a fresh BAZAARA_SEARCH_DATA directory. Leave the recovery files untouched for recovery.`);
        }
      }
    }
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.db.exec(SCHEMA_SQL);
    const version = this.db.prepare("SELECT value FROM metadata WHERE key='schema_version'").get()?.value;
    if (!version) this.db.prepare("INSERT INTO metadata(key,value) VALUES('schema_version',?)").run(String(SCHEMA_VERSION));
    else if (Number(version) !== SCHEMA_VERSION) throw new Error(`Unsupported schema version ${version}`);
    this.resetInterruptedQueue();
  }

  close() { this.db.close(); }
  backup(file){
    const target=path.resolve(file);if(fs.existsSync(target))throw new Error('Backup destination already exists');
    fs.mkdirSync(path.dirname(target),{recursive:true,mode:0o700});
    this.db.prepare('VACUUM INTO ?').run(target);fs.chmodSync(target,0o600);
    return {path:target,bytes:fs.statSync(target).size};
  }

  resetInterruptedQueue() {
    this.db.prepare("UPDATE crawl_queue SET status='pending', updated_at=? WHERE status='processing'").run(nowIso());
  }

  enqueue(url, { depth=0, priority=0, discoveredFrom=null, revisit=false }={}) {
    const host = new URL(url).hostname;
    const hash = sha256(url);
    const now = nowIso();
    this.db.prepare(`
      INSERT INTO crawl_queue(url,url_hash,domain,depth,priority,status,attempts,discovered_from,next_fetch_at,created_at,updated_at)
      VALUES(?,?,?,?,?,'pending',0,?,NULL,?,?)
      ON CONFLICT(url) DO UPDATE SET
        priority=MAX(crawl_queue.priority, excluded.priority),
        depth=MIN(crawl_queue.depth, excluded.depth),
        status=CASE WHEN ? THEN 'pending' ELSE crawl_queue.status END,
        next_fetch_at=CASE WHEN ? THEN NULL ELSE crawl_queue.next_fetch_at END,
        updated_at=excluded.updated_at
    `).run(url, hash, host, depth, priority, discoveredFrom, now, now, revisit?1:0, revisit?1:0);
  }


  requeueDocuments(limit=1000) {
    const rows=this.db.prepare("SELECT d.url FROM documents d LEFT JOIN document_policy p ON p.document_id=d.id WHERE COALESCE(p.visibility,'public')<>'private' ORDER BY d.fetched_at ASC LIMIT ?").all(Math.max(1,Math.min(50000,Number(limit)||1000)));
    for (const row of rows) this.enqueue(row.url,{depth:0,priority:20,revisit:true});
    return rows.map(r=>r.url);
  }

  scheduleRecrawls(recrawlDays=7, limit=250) {
    const cutoff=new Date(Date.now()-Math.max(1,recrawlDays)*86400000).toISOString();
    const rows=this.db.prepare(`
      SELECT q.id FROM crawl_queue q JOIN documents d ON d.url=q.url LEFT JOIN document_policy p ON p.document_id=d.id
      WHERE q.status='done' AND COALESCE(p.visibility,'public')<>'private' AND d.fetched_at < ? ORDER BY d.fetched_at ASC LIMIT ?
    `).all(cutoff,limit);
    const upd=this.db.prepare("UPDATE crawl_queue SET status='pending',next_fetch_at=NULL,updated_at=? WHERE id=? AND status='done'");
    for (const r of rows) upd.run(nowIso(),r.id);
    return rows.length;
  }

  reserveQueue(limit=10) {
    const rows = this.db.prepare(`
      SELECT * FROM crawl_queue
      WHERE status='pending' AND (next_fetch_at IS NULL OR next_fetch_at <= ?)
      ORDER BY priority DESC, id ASC LIMIT ?
    `).all(nowIso(), limit);
    const mark = this.db.prepare("UPDATE crawl_queue SET status='processing', attempts=attempts+1, updated_at=? WHERE id=? AND status='pending'");
    const reserved=[];
    for (const row of rows) {
      const r=mark.run(nowIso(), row.id);
      if (r.changes) reserved.push(row);
    }
    return reserved;
  }

  queueDone(id) { this.db.prepare("UPDATE crawl_queue SET status='done', last_error=NULL, updated_at=? WHERE id=?").run(nowIso(), id); }
  queueRetry(id, error, delayMs) {
    const next = new Date(Date.now()+delayMs).toISOString();
    this.db.prepare("UPDATE crawl_queue SET status=CASE WHEN attempts>=4 THEN 'failed' ELSE 'pending' END,last_error=?,next_fetch_at=?,updated_at=? WHERE id=?")
      .run(String(error).slice(0,1000), next, nowIso(), id);
  }

  getDomain(host) { return this.db.prepare('SELECT * FROM domains WHERE host=?').get(host); }
  upsertDomain(host, patch={}) {
    const old=this.getDomain(host) ?? {};
    this.db.prepare(`
      INSERT INTO domains(host,robots_txt,robots_fetched_at,crawl_delay_ms,last_fetch_at,authority,pages_indexed)
      VALUES(?,?,?,?,?,?,?)
      ON CONFLICT(host) DO UPDATE SET
        robots_txt=excluded.robots_txt,
        robots_fetched_at=excluded.robots_fetched_at,
        crawl_delay_ms=excluded.crawl_delay_ms,
        last_fetch_at=excluded.last_fetch_at,
        authority=excluded.authority,
        pages_indexed=excluded.pages_indexed
    `).run(host,
      patch.robots_txt ?? old.robots_txt ?? null,
      patch.robots_fetched_at ?? old.robots_fetched_at ?? null,
      patch.crawl_delay_ms ?? old.crawl_delay_ms ?? null,
      patch.last_fetch_at ?? old.last_fetch_at ?? null,
      patch.authority ?? old.authority ?? 0,
      patch.pages_indexed ?? old.pages_indexed ?? 0);
  }

  upsertDocument(doc,policy={visibility:'public'}) {
    const existing = this.db.prepare('SELECT id FROM documents WHERE url=?').get(doc.url);
    const duplicate = doc.content_hash ? this.db.prepare(`SELECT d.id,d.url FROM documents d LEFT JOIN document_policy p ON p.document_id=d.id WHERE d.content_hash=? AND d.url<>? AND d.duplicate_of IS NULL AND ${policy.visibility==='private'?"p.visibility='private' AND p.owner_id=? AND p.tenant_id=?":"COALESCE(p.visibility,'public')<>'private'"} LIMIT 1`).get(doc.content_hash,doc.url,...(policy.visibility==='private'?[policy.ownerId,policy.tenantId]:[])) : null;
    const duplicateOf = duplicate?.id ?? null;
    const indexable = doc.indexable && !duplicateOf ? 1 : 0;
    let id;
    if (existing) {
      id=existing.id;
      this.db.prepare(`UPDATE documents SET canonical_url=?,domain=?,title=?,description=?,body=?,language=?,content_type=?,status_code=?,content_hash=?,duplicate_of=?,published_at=?,fetched_at=?,indexed_at=?,word_count=?,indexable=?,is_news=?,is_video=?,is_product=?,is_book=?,quality_score=?,freshness_score=? WHERE id=?`)
        .run(doc.canonical_url,doc.domain,doc.title,doc.description,doc.body,doc.language,doc.content_type,doc.status_code,doc.content_hash,duplicateOf,doc.published_at,doc.fetched_at,nowIso(),doc.word_count,indexable,doc.is_news?1:0,doc.is_video?1:0,doc.is_product?1:0,doc.is_book?1:0,doc.quality_score,doc.freshness_score,id);
      this.db.prepare('DELETE FROM documents_fts WHERE rowid=?').run(id);
    } else {
      const r=this.db.prepare(`INSERT INTO documents(url,url_hash,canonical_url,domain,title,description,body,language,content_type,status_code,content_hash,duplicate_of,published_at,fetched_at,indexed_at,word_count,indexable,is_news,is_video,is_product,is_book,quality_score,freshness_score) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
        .run(doc.url,sha256(doc.url),doc.canonical_url,doc.domain,doc.title,doc.description,doc.body,doc.language,doc.content_type,doc.status_code,doc.content_hash,duplicateOf,doc.published_at,doc.fetched_at,nowIso(),doc.word_count,indexable,doc.is_news?1:0,doc.is_video?1:0,doc.is_product?1:0,doc.is_book?1:0,doc.quality_score,doc.freshness_score);
      id=Number(r.lastInsertRowid);
    }
    if (indexable) this.db.prepare('INSERT INTO documents_fts(rowid,title,description,body) VALUES(?,?,?,?)').run(id,lexicalIndexText(doc.title),lexicalIndexText(doc.description),lexicalIndexText(`${doc.body}\n${doc.url}`));
    return { id, duplicateOf, indexable: !!indexable };
  }

  rebuildLexicalIndex() {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.exec('DELETE FROM documents_fts');
      const insert=this.db.prepare('INSERT INTO documents_fts(rowid,title,description,body) VALUES(?,?,?,?)');
      const rows=this.db.prepare('SELECT id,title,description,body,url FROM documents WHERE indexable=1').all();
      for(const row of rows)insert.run(row.id,lexicalIndexText(row.title),lexicalIndexText(row.description),lexicalIndexText(`${row.body}\n${row.url}`));
      this.db.exec('COMMIT');return {documents:rows.length,tokenizer:'unicode61-with-CJK-bigrams'};
    }catch(error){this.db.exec('ROLLBACK');throw error;}
  }

  setProvenance(documentId,provenance) {
    this.db.prepare('INSERT INTO document_sources(document_id,provenance_json) VALUES(?,?) ON CONFLICT(document_id) DO UPDATE SET provenance_json=excluded.provenance_json').run(documentId,JSON.stringify(provenance));
  }

  replaceLinks(documentId, links) {
    this.db.prepare('DELETE FROM links WHERE from_document_id=?').run(documentId);
    const ins=this.db.prepare('INSERT OR IGNORE INTO links(from_document_id,to_url,to_url_hash,anchor,rel) VALUES(?,?,?,?,?)');
    for (const l of links) ins.run(documentId,l.url,sha256(l.url),l.anchor ?? '',l.rel ?? '');
  }

  replaceImages(documentId, images) {
    this.db.prepare('DELETE FROM images WHERE document_id=?').run(documentId);
    const ins=this.db.prepare('INSERT OR IGNORE INTO images(document_id,url,alt,title,width,height) VALUES(?,?,?,?,?,?)');
    for (const x of images.slice(0,100)){
      ins.run(documentId,x.url,x.alt ?? '',x.title ?? '',x.width ?? null,x.height ?? null);
      const image=this.db.prepare('SELECT id FROM images WHERE document_id=? AND url=?').get(documentId,x.url);
      const safety=['safe','unknown','explicit','suspicious','phishing','malware','deceptive'].includes(x.visualSafety||x.safety)?x.visualSafety||x.safety:'unknown';
      this.db.prepare('INSERT OR REPLACE INTO image_policy(image_id,safety,license) VALUES(?,?,?)').run(image.id,safety,typeof x.license==='string'?x.license.slice(0,2000):null);
    }
  }

  setEmbedding(documentId, {provider,model,vector}) {
    this.db.prepare(`INSERT INTO document_embeddings(document_id,provider,model,dimensions,vector_json,updated_at) VALUES(?,?,?,?,?,?) ON CONFLICT(document_id) DO UPDATE SET provider=excluded.provider,model=excluded.model,dimensions=excluded.dimensions,vector_json=excluded.vector_json,updated_at=excluded.updated_at`)
      .run(documentId,provider,model,vector.length,JSON.stringify(vector),nowIso());
  }

  setPolicy(documentId,policy) {
    this.db.prepare(`INSERT INTO document_policy(document_id,visibility,owner_id,tenant_id,safety,spam_score,author,structured_json) VALUES(?,?,?,?,?,?,?,?)
      ON CONFLICT(document_id) DO UPDATE SET visibility=excluded.visibility,owner_id=excluded.owner_id,tenant_id=excluded.tenant_id,safety=excluded.safety,spam_score=excluded.spam_score,author=excluded.author,structured_json=excluded.structured_json`)
      .run(documentId,policy.visibility,policy.ownerId,policy.tenantId,policy.safety,policy.spamScore,policy.author,JSON.stringify(policy.structuredData).slice(0,100000));
  }

  excludeUrl(url) {
    const rows=this.db.prepare("SELECT d.id FROM documents d LEFT JOIN document_policy p ON p.document_id=d.id WHERE (d.url=? OR d.canonical_url=?) AND COALESCE(p.visibility,'public')<>'private'").all(url,url);
    for(const row of rows){this.db.prepare('UPDATE documents SET indexable=0 WHERE id=?').run(row.id);this.db.prepare('DELETE FROM documents_fts WHERE rowid=?').run(row.id);}
    return rows.length;
  }

  addSuggestion(value, weight=1, source='index') {
    const v=String(value ?? '').trim().replace(/\s+/g,' ').slice(0,180);
    if (!safeSuggestion(v)) return;
    const n=v.toLowerCase();
    this.db.prepare(`INSERT INTO suggestions(value,normalized,weight,source,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(value) DO UPDATE SET weight=suggestions.weight+excluded.weight,updated_at=excluded.updated_at`).run(v,n,weight,source,nowIso());
  }

  logQuery(query, count) {
    const normalized=String(query).trim().toLowerCase();
    this.db.prepare('INSERT INTO query_log(query,normalized,result_count,created_at) VALUES(?,?,?,?)').run(query,normalized,count,nowIso());
    // Query logs are never a public autocomplete source. Caller must enforce
    // explicit consent and incognito mode before invoking this method.
  }

  pruneQueryLog(retentionDays=7) {
    this.db.prepare('DELETE FROM query_log WHERE created_at<?').run(new Date(Date.now()-Math.max(1,retentionDays)*86400000).toISOString());
  }

  status({includePrivate=false}={}) {
    const one = sql => Number(this.db.prepare(sql).get()?.n ?? 0);
    const visible=includePrivate?'1':"COALESCE(p.visibility,'public')<>'private'";
    const documentCount=extra=>one(`SELECT COUNT(*) n FROM documents d LEFT JOIN document_policy p ON p.document_id=d.id WHERE ${visible} ${extra}`);
    const queueCount=status=>one(`SELECT COUNT(*) n FROM crawl_queue q LEFT JOIN documents d ON d.url=q.url LEFT JOIN document_policy p ON p.document_id=d.id WHERE ${visible} AND q.status='${status}'`);
    return {
      documents: documentCount(''),
      indexableDocuments: documentCount('AND d.indexable=1'),
      publicIndexableDocuments: one("SELECT COUNT(*) n FROM documents d LEFT JOIN document_policy p ON p.document_id=d.id WHERE d.indexable=1 AND COALESCE(p.visibility,'public')<>'private'"),
      publicImages: one("SELECT COUNT(*) n FROM images i JOIN documents d ON d.id=i.document_id LEFT JOIN document_policy p ON p.document_id=d.id WHERE d.indexable=1 AND COALESCE(p.visibility,'public')<>'private'"),
      newsDocuments: documentCount('AND d.indexable=1 AND d.is_news=1'),
      videoDocuments: documentCount('AND d.indexable=1 AND d.is_video=1'),
      productDocuments: documentCount('AND d.indexable=1 AND d.is_product=1'),
      bookDocuments: documentCount('AND d.indexable=1 AND d.is_book=1'),
      images: one(`SELECT COUNT(*) n FROM images i JOIN documents d ON d.id=i.document_id LEFT JOIN document_policy p ON p.document_id=d.id WHERE ${visible}`),
      links: one(`SELECT COUNT(*) n FROM links l JOIN documents d ON d.id=l.from_document_id LEFT JOIN document_policy p ON p.document_id=d.id WHERE ${visible}`),
      queuePending: queueCount('pending'),
      queueFailed: queueCount('failed'),
      domains: one(`SELECT COUNT(DISTINCT d.domain) n FROM documents d LEFT JOIN document_policy p ON p.document_id=d.id WHERE ${visible}`)
    };
  }

  coverage() {
    const publicWhere="d.indexable=1 AND COALESCE(p.visibility,'public')<>'private'";
    return {
      scope:'local-permitted-corpus',globalWebCoverage:false,
      publicDocuments:Number(this.db.prepare(`SELECT COUNT(*) count FROM documents d LEFT JOIN document_policy p ON p.document_id=d.id WHERE ${publicWhere}`).get().count),
      languages:this.db.prepare(`SELECT COALESCE(NULLIF(d.language,''),'und') language,COUNT(*) documents FROM documents d LEFT JOIN document_policy p ON p.document_id=d.id WHERE ${publicWhere} GROUP BY language ORDER BY documents DESC LIMIT 100`).all(),
      contentTypes:this.db.prepare(`SELECT d.content_type contentType,COUNT(*) documents FROM documents d LEFT JOIN document_policy p ON p.document_id=d.id WHERE ${publicWhere} GROUP BY content_type ORDER BY documents DESC LIMIT 30`).all(),
      importedPublicDocuments:Number(this.db.prepare(`SELECT COUNT(*) count FROM documents d JOIN document_sources s ON s.document_id=d.id LEFT JOIN document_policy p ON p.document_id=d.id WHERE ${publicWhere} AND json_extract(s.provenance_json,'$.method')='operator-import'`).get().count),
      crawlFrontier:this.db.prepare("SELECT q.status,COUNT(*) urls FROM crawl_queue q LEFT JOIN documents d ON d.url=q.url LEFT JOIN document_policy p ON p.document_id=d.id WHERE COALESCE(p.visibility,'public')<>'private' GROUP BY q.status").all(),
      latestPublicIndexedAt:this.db.prepare(`SELECT MAX(d.indexed_at) indexedAt FROM documents d LEFT JOIN document_policy p ON p.document_id=d.id WHERE ${publicWhere}`).get()?.indexedAt||null,
      tokenizer:'unicode61-with-CJK-bigrams',translation:false
    };
  }
}
