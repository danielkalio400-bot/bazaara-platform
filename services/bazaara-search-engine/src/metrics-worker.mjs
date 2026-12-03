import { parentPort, workerData } from 'node:worker_threads';
import { DatabaseSync } from 'node:sqlite';
import { SearchDb } from './db.mjs';

// Public statistics can scan a large frontier. Run them off the HTTP event loop,
// using a read-only connection and one consistent snapshot, never opening a
// SearchDb instance (which would reset another process's crawl reservations).
const db = new DatabaseSync(workerData.dbPath, { readOnly: true });
parentPort.on('message', () => {
  try {
    db.exec('BEGIN');
    const context = { db };
    const status = SearchDb.prototype.status.call(context);
    const coverage = SearchDb.prototype.coverage.call(context);
    db.exec('COMMIT');
    parentPort.postMessage({ status, coverage, measuredAt: new Date().toISOString() });
  } catch {
    try { db.exec('ROLLBACK'); } catch {}
    parentPort.postMessage({ unavailable: true });
  }
});
