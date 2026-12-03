import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { EcosystemError, requireThat, sha256 } from '../../../packages/ecosystem-contracts/src/index.mjs';

export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
}
export function principal(claims) { return sha256(`${claims.iss}\n${claims.sub}\n${claims.workspace ?? ''}`); }
export class EcosystemStore {
  constructor(file = ':memory:', { now = Date.now } = {}) {
    this.now = now;
    if (file !== ':memory:') {
      const journals = [`${file}-wal`, `${file}-shm`].filter(value => fs.existsSync(value));
      if (journals.length) {
        let valid = false, fd;
        try { fd = fs.openSync(file, 'r'); const header = Buffer.alloc(16); valid = fs.fstatSync(fd).size >= 100 && fs.readSync(fd, header, 0, 16, 0) === 16 && header.equals(Buffer.from('SQLite format 3\0')); } catch {} finally { if (fd !== undefined) fs.closeSync(fd); }
        if (!valid) throw new Error('Ecosystem SQLite recovery files remain without a valid main database. Preserve them and restore a complete backup, or explicitly configure a fresh ECOSYSTEM_DATA_PATH.');
      }
      fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    }
    this.db = new DatabaseSync(file);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS metadata(key TEXT PRIMARY KEY,value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS request_nonces(id TEXT PRIMARY KEY, expires_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY,issuer TEXT NOT NULL,namespace TEXT NOT NULL,type TEXT NOT NULL,schema_version INTEGER NOT NULL,entity_id TEXT NOT NULL,idempotency_key TEXT NOT NULL,body TEXT NOT NULL,body_hash TEXT NOT NULL,created_at INTEGER NOT NULL, UNIQUE(issuer,namespace,idempotency_key));
      CREATE TABLE IF NOT EXISTS deliveries(id TEXT PRIMARY KEY,event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,consumer TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending',attempts INTEGER NOT NULL DEFAULT 0,available_at INTEGER NOT NULL,lease_until INTEGER,lease_token TEXT,last_error_code TEXT,completed_at INTEGER,UNIQUE(event_id,consumer));
      CREATE INDEX IF NOT EXISTS delivery_due ON deliveries(consumer,status,available_at);
      CREATE TABLE IF NOT EXISTS ai_usage(principal TEXT NOT NULL,day TEXT NOT NULL,reserved_tokens INTEGER NOT NULL DEFAULT 0,charged_tokens INTEGER NOT NULL DEFAULT 0,reserved_cost INTEGER NOT NULL DEFAULT 0,charged_cost INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(principal,day));
      CREATE TABLE IF NOT EXISTS ai_operations(id TEXT PRIMARY KEY,principal TEXT NOT NULL,day TEXT NOT NULL,idempotency_key TEXT NOT NULL,body_hash TEXT NOT NULL,route TEXT NOT NULL,status TEXT NOT NULL,reserved_tokens INTEGER NOT NULL,reserved_cost INTEGER NOT NULL,created_at INTEGER NOT NULL,completed_at INTEGER,error_code TEXT,UNIQUE(principal,day,idempotency_key));
      CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY AUTOINCREMENT,request_id TEXT NOT NULL,principal TEXT NOT NULL,action TEXT NOT NULL,outcome TEXT NOT NULL,resource_id TEXT,created_at INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS audit_principal ON audit(principal,created_at);`);
    const version = this.db.prepare("SELECT value FROM metadata WHERE key='schema_version'").get()?.value;
    if (!version) this.db.prepare("INSERT INTO metadata(key,value) VALUES('schema_version','1')").run();
    else if (version !== '1') { this.db.close(); throw new Error('Unsupported ecosystem database schema version.'); }
    if (file !== ':memory:') fs.chmodSync(file, 0o600);
    this.recoverInterruptedAi();
  }
  close() { this.db.close(); }
  recoverInterruptedAi() {
    // The maximum provider deadline is 60s. Wait 120s before settling stale claims so opening a
    // second diagnostic connection cannot settle an active inference. Never repeat provider calls.
    for (const operation of this.db.prepare("SELECT * FROM ai_operations WHERE status='processing' AND created_at<=?").all(this.now()-120000)) this.finishAi(operation.id, {tokens:operation.reserved_tokens,cost:operation.reserved_cost,errorCode:'INTERRUPTED'});
  }
  transaction(operation) {
    this.db.exec('BEGIN IMMEDIATE');
    try { const result = operation(); this.db.exec('COMMIT'); return result; } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
  consumeNonce(claims) {
    const id = sha256(`${claims.iss}:${claims.jti}`);
    this.db.prepare('DELETE FROM request_nonces WHERE expires_at<=?').run(this.now());
    try { this.db.prepare('INSERT INTO request_nonces(id,expires_at) VALUES(?,?)').run(id, claims.exp * 1000); }
    catch { throw new EcosystemError('REPLAYED_REQUEST', 'Issue a fresh workload signature for each request.', 409); }
  }
  audit(claims, requestId, action, outcome, resourceId = null) {
    this.db.prepare('INSERT INTO audit(request_id,principal,action,outcome,resource_id,created_at) VALUES(?,?,?,?,?,?)').run(requestId, principal(claims), action, outcome, resourceId, this.now());
  }
  publish(input, subscriptions) {
    return this.transaction(() => {
      const body = canonical(input), hash = sha256(body);
      const existing = this.db.prepare('SELECT id,body_hash FROM events WHERE issuer=? AND namespace=? AND idempotency_key=?').get(input.issuer, input.namespace, input.idempotency_key);
      if (existing) { requireThat(existing.body_hash === hash, 'IDEMPOTENCY_CONFLICT', 'This idempotency key already describes a different event.', 409); return { id: existing.id, duplicate: true }; }
      requireThat(!this.db.prepare('SELECT id FROM events WHERE id=?').get(input.id), 'EVENT_ID_CONFLICT', 'Use a unique immutable event ID.', 409);
      this.db.prepare('INSERT INTO events(id,issuer,namespace,type,schema_version,entity_id,idempotency_key,body,body_hash,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)').run(input.id,input.issuer,input.namespace,input.type,input.schema_version,input.entity_id,input.idempotency_key,body,hash,this.now());
      let deliveries = 0;
      for (const subscription of subscriptions) if (subscription.event_types.includes(input.type) && subscription.boundaries.includes(input.boundary)) {
        this.db.prepare('INSERT INTO deliveries(id,event_id,consumer,available_at) VALUES(?,?,?,?)').run(randomUUID(), input.id, subscription.consumer, this.now()); deliveries++;
      }
      return { id: input.id, duplicate: false, deliveries };
    });
  }
  claim(consumer, namespace, limit = 10) {
    return this.transaction(() => {
      const now = this.now();
      this.db.prepare("UPDATE deliveries SET status=CASE WHEN attempts>=5 THEN 'dead_letter' ELSE 'pending' END,lease_until=NULL,lease_token=NULL,available_at=?,last_error_code='LEASE_EXPIRED' WHERE status='processing' AND lease_until<=?").run(now,now);
      const rows = this.db.prepare("SELECT d.id,d.attempts,e.body FROM deliveries d JOIN events e ON e.id=d.event_id WHERE d.consumer=? AND e.namespace=? AND d.status='pending' AND d.available_at<=? ORDER BY e.created_at,d.id LIMIT ?").all(consumer,namespace,now,limit);
      return rows.map(row => {
        const token = randomUUID(), expires = now + 60000;
        this.db.prepare("UPDATE deliveries SET status='processing',attempts=attempts+1,lease_until=?,lease_token=? WHERE id=? AND status='pending'").run(expires, token, row.id);
        const event = JSON.parse(row.body); delete event.namespace;
        return { delivery_id: row.id, lease_token: token, lease_expires_at: new Date(expires).toISOString(), attempt: row.attempts + 1, event };
      });
    });
  }
  acknowledge(id, consumer, namespace, token, success, errorCode = 'CONSUMER_FAILED') {
    return this.transaction(() => {
      const row = this.db.prepare('SELECT d.*,e.namespace FROM deliveries d JOIN events e ON e.id=d.event_id WHERE d.id=? AND d.consumer=? AND e.namespace=?').get(id,consumer,namespace);
      requireThat(row && row.lease_token === token, 'DELIVERY_NOT_FOUND', 'No matching delivery lease exists in this context.', 404);
      if (row.status === 'completed' && success) return { status: 'completed', duplicate: true };
      requireThat(row.status === 'processing' && row.lease_until > this.now(), 'LEASE_EXPIRED', 'Delivery lease expired; claim it again.', 409);
      const status = success ? 'completed' : row.attempts >= 5 ? 'dead_letter' : 'pending';
      const delay = Math.min(3600000, 1000 * 2 ** (row.attempts - 1));
      this.db.prepare('UPDATE deliveries SET status=?,available_at=?,lease_until=NULL,last_error_code=?,completed_at=? WHERE id=?').run(status,this.now()+delay,success ? null : errorCode,success ? this.now() : null,id);
      return { status, duplicate: false };
    });
  }
  deadLetters(consumer, namespace) { return this.db.prepare("SELECT d.id delivery_id,d.event_id,d.attempts,d.last_error_code,e.type,e.created_at FROM deliveries d JOIN events e ON e.id=d.event_id WHERE d.consumer=? AND e.namespace=? AND d.status='dead_letter' ORDER BY e.created_at DESC LIMIT 100").all(consumer,namespace); }
  replay(id, consumer, namespace) {
    const result = this.db.prepare("UPDATE deliveries SET status='pending',attempts=0,available_at=?,lease_token=NULL,lease_until=NULL,last_error_code=NULL WHERE id=? AND consumer=? AND status='dead_letter' AND event_id IN (SELECT id FROM events WHERE namespace=?)").run(this.now(),id,consumer,namespace);
    requireThat(result.changes === 1, 'DELIVERY_NOT_FOUND', 'No dead-letter delivery exists in this context.', 404);
    return { status: 'pending' };
  }
  reserveAi(claims, input, route, tokens, cost, limits) {
    return this.transaction(() => {
      const owner = principal(claims), day = new Date(this.now()).toISOString().slice(0,10), hash = sha256(canonical(input));
      const old = this.db.prepare('SELECT * FROM ai_operations WHERE principal=? AND day=? AND idempotency_key=?').get(owner,day,input.idempotency_key);
      if (old) { requireThat(old.body_hash === hash, 'IDEMPOTENCY_CONFLICT', 'This key already describes another inference.', 409); throw new EcosystemError('INFERENCE_ALREADY_SUBMITTED', `This inference was already submitted (${old.status}); it will not be charged or executed twice.`, 409); }
      this.db.prepare('INSERT OR IGNORE INTO ai_usage(principal,day) VALUES(?,?)').run(owner,day);
      const usage = this.db.prepare('SELECT * FROM ai_usage WHERE principal=? AND day=?').get(owner,day);
      requireThat(usage.reserved_tokens + usage.charged_tokens + tokens <= limits.maxDailyTokens && usage.reserved_cost + usage.charged_cost + cost <= limits.maxDailyCostMicros, 'AI_QUOTA_EXCEEDED', 'Daily inference quota would be exceeded.', 429);
      const id = randomUUID();
      this.db.prepare('UPDATE ai_usage SET reserved_tokens=reserved_tokens+?,reserved_cost=reserved_cost+? WHERE principal=? AND day=?').run(tokens,cost,owner,day);
      this.db.prepare("INSERT INTO ai_operations(id,principal,day,idempotency_key,body_hash,route,status,reserved_tokens,reserved_cost,created_at) VALUES(?,?,?,?,?,?,'processing',?,?,?)").run(id,owner,day,input.idempotency_key,hash,route,tokens,cost,this.now());
      return { id, tokens, cost };
    });
  }
  finishAi(id, { tokens, cost, errorCode = null }) {
    return this.transaction(() => {
      const operation = this.db.prepare("SELECT * FROM ai_operations WHERE id=? AND status='processing'").get(id);
      if (!operation) return false;
      this.db.prepare('UPDATE ai_usage SET reserved_tokens=reserved_tokens-?,reserved_cost=reserved_cost-?,charged_tokens=charged_tokens+?,charged_cost=charged_cost+? WHERE principal=? AND day=?').run(operation.reserved_tokens,operation.reserved_cost,tokens,cost,operation.principal,operation.day);
      this.db.prepare('UPDATE ai_operations SET status=?,completed_at=?,error_code=? WHERE id=?').run(errorCode ? 'failed' : 'completed',this.now(),errorCode,id);
      return true;
    });
  }
  quota(claims) {
    const day = new Date(this.now()).toISOString().slice(0,10);
    return this.db.prepare('SELECT day,reserved_tokens,charged_tokens,reserved_cost,charged_cost FROM ai_usage WHERE principal=? AND day=?').get(principal(claims),day) ?? { day,reserved_tokens:0,charged_tokens:0,reserved_cost:0,charged_cost:0 };
  }
  auditRows(claims) { return this.db.prepare('SELECT request_id,action,outcome,resource_id,created_at FROM audit WHERE principal=? ORDER BY id DESC LIMIT 100').all(principal(claims)); }
  prune(retentionDays) {
    this.recoverInterruptedAi();
    const eventCutoff = this.now() - retentionDays * 86400000, auditCutoff = this.now() - 30 * 86400000;
    this.db.prepare('DELETE FROM events WHERE created_at<?').run(eventCutoff);
    this.db.prepare('DELETE FROM audit WHERE created_at<?').run(auditCutoff);
    this.db.prepare("DELETE FROM ai_operations WHERE created_at<? AND status!='processing'").run(auditCutoff);
    this.db.prepare('DELETE FROM ai_usage WHERE day<?').run(new Date(auditCutoff).toISOString().slice(0,10));
  }
  stats() { return { events: this.db.prepare('SELECT COUNT(*) count FROM events').get().count, delivery_states: this.db.prepare('SELECT status,COUNT(*) count FROM deliveries GROUP BY status').all() }; }
}
