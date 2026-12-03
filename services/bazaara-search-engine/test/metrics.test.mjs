import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {SearchDb} from '../src/db.mjs';
import {PublicMetrics} from '../src/metrics.mjs';

test('metrics use a read-only worker and never reset active crawl reservations',async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'bazaara-metrics-'));
  const file=path.join(root,'search.sqlite'), db=new SearchDb(file), metrics=new PublicMetrics(file,{ttlMs:0});
  try {
    db.enqueue('https://publisher.example/queued');
    db.reserveQueue(1);
    const collected=await metrics.get({waitMs:5000});
    assert.equal(collected.status.documents,0);
    assert.equal(collected.coverage.globalWebCoverage,false);
    assert.equal(db.db.prepare('SELECT status FROM crawl_queue').get().status,'processing');
    assert.equal(collected.stale,false);
    const next=await metrics.get();
    assert.equal(next.stale,true);
    assert.equal(next.status.documents,0);
  } finally {await metrics.close();db.close();await fs.rm(root,{recursive:true,force:true});}
});
