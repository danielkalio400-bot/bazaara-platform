import { Worker } from 'node:worker_threads';

export class PublicMetrics {
  constructor(dbPath, { ttlMs = 15000 } = {}) {
    this.dbPath = dbPath;
    this.ttlMs = ttlMs;
    this.snapshot = null;
    this.pending = null;
    this.worker = null;
  }
  collect() {
    if (this.pending) return this.pending;
    if (!this.worker) {
      this.worker = new Worker(new URL('./metrics-worker.mjs', import.meta.url), { workerData: { dbPath: this.dbPath } });
      this.worker.unref();
    }
    const worker = this.worker;
    this.pending = new Promise(resolve => {
      const done = data => {
        worker.off('message', message); worker.off('error', failed); worker.off('exit', exited);
        this.pending = null;
        if (!data.unavailable) this.snapshot = { ...data, completedAt: Date.now() };
        resolve(this.snapshot);
      };
      const message = data => done(data);
      const failed = () => { this.worker = null; done({ unavailable: true }); };
      const exited = () => { this.worker = null; done({ unavailable: true }); };
      worker.once('message', message); worker.once('error', failed); worker.once('exit', exited);
      worker.postMessage('collect');
    });
    return this.pending;
  }
  async get({ waitMs = 1500 } = {}) {
    if (this.snapshot && Date.now() - this.snapshot.completedAt < this.ttlMs) return { ...this.snapshot, stale: false };
    const collection = this.collect();
    if (this.snapshot) return { ...this.snapshot, stale: true };
    let timer;
    const value = await Promise.race([collection, new Promise(resolve => { timer = setTimeout(() => resolve(null), waitMs); })]);
    clearTimeout(timer);
    return value ? { ...value, stale: false } : { status: {}, coverage: {}, measuredAt: null, stale: true, pending: true };
  }
  async close() { if (this.worker) await this.worker.terminate(); this.worker = null; }
}
