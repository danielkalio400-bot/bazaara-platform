import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EcosystemStore } from '../src/store.mjs';
const event = namespace => ({id:'event-1',issuer:'news',namespace,type:'STORY_UPDATED',schema_version:1,entity_id:'story-1',boundary:namespace==='public'?'public':'private',idempotency_key:'event-1',data:{version:1}});
const subscriptions = [{consumer:'search',event_types:['STORY_UPDATED'],boundaries:['public','private']}];
test('event plus delivery commit atomically, suppress duplicates and survive reopening',() => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(),'ecosystem-test-')), file = path.join(folder,'events.sqlite');
  try {
    let store = new EcosystemStore(file); assert.equal(store.publish(event('public'),subscriptions).deliveries,1);
    assert.equal(store.publish(event('public'),subscriptions).duplicate,true);
    assert.throws(() => store.publish({...event('public'),data:{version:2}},subscriptions),/different event/);
    assert.equal(store.stats().events,1); store.close(); store = new EcosystemStore(file);
    assert.equal(store.claim('search','private:user-2').length,0);
    const claimed = store.claim('search','public'); assert.equal(claimed.length,1); assert.equal(store.claim('search','public').length,0);
    assert.throws(() => store.acknowledge(claimed[0].delivery_id,'search','private:user-2',claimed[0].lease_token,true),/matching delivery/);
    assert.equal(store.acknowledge(claimed[0].delivery_id,'search','public',claimed[0].lease_token,true).status,'completed');
    assert.equal(store.acknowledge(claimed[0].delivery_id,'search','public',claimed[0].lease_token,true).duplicate,true); store.close();
  } finally { fs.rmSync(folder,{recursive:true,force:true}); }
});
test('expired leases recover, retries back off, poison events enter DLQ and replay preserves namespace isolation',() => {
  let now = 1700000000000; const store = new EcosystemStore(':memory:',{now:()=>now});
  try {
    store.publish(event('private:user-1'),subscriptions);
    const first = store.claim('search','private:user-1')[0]; now += 61000;
    assert.throws(() => store.acknowledge(first.delivery_id,'search','private:user-1',first.lease_token,true),/expired/);
    for (let attempt = 2; attempt <= 5; attempt++) {
      const current = store.claim('search','private:user-1')[0]; assert.equal(current.attempt,attempt);
      const outcome = store.acknowledge(current.delivery_id,'search','private:user-1',current.lease_token,false,'INDEX_FAILED');
      assert.equal(outcome.status,attempt === 5?'dead_letter':'pending');
      if (attempt < 5) { assert.equal(store.claim('search','private:user-1').length,0); now += 20000; }
    }
    assert.equal(store.deadLetters('search','private:user-1').length,1); assert.equal(store.deadLetters('search','private:user-2').length,0);
    assert.throws(() => store.replay(first.delivery_id,'search','private:user-2'),/dead-letter/);
    store.replay(first.delivery_id,'search','private:user-1'); assert.equal(store.claim('search','private:user-1')[0].attempt,1);
  } finally { store.close(); }
});
test('quota reservations are durable, atomic, scoped and idempotent; stale inference charges conservatively',() => {
  let now = 1700000000000; const store = new EcosystemStore(':memory:',{now:()=>now});
  const claims = {iss:'search',sub:'user-1',workspace:null}, input = {idempotency_key:'inference-1',prompt:'content must never persist'};
  try {
    const operation = store.reserveAi(claims,input,'local',100,10,{maxDailyTokens:150,maxDailyCostMicros:15});
    assert.throws(() => store.reserveAi(claims,{...input,idempotency_key:'inference-2'},'local',100,10,{maxDailyTokens:150,maxDailyCostMicros:15}),/quota/);
    assert.throws(() => store.reserveAi(claims,input,'local',100,10,{maxDailyTokens:150,maxDailyCostMicros:15}),/already submitted/);
    assert.throws(() => store.reserveAi(claims,{...input,prompt:'changed'},'local',100,10,{maxDailyTokens:150,maxDailyCostMicros:15}),/already describes/);
    assert.equal(store.quota({...claims,sub:'user-2'}).reserved_tokens,0);
    store.recoverInterruptedAi(); assert.equal(store.quota(claims).reserved_tokens,100);
    now += 121000; store.recoverInterruptedAi(); assert.equal(store.quota(claims).charged_tokens,100); assert.equal(store.quota(claims).reserved_tokens,0);
    assert.equal(store.finishAi(operation.id,{tokens:100,cost:10}),false);
    assert.equal(JSON.stringify(store.db.prepare('SELECT * FROM ai_operations').all()).includes(input.prompt),false);
  } finally { store.close(); }
});
test('orphan SQLite journals are preserved and request nonces reject replay',() => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(),'ecosystem-journal-')),file = path.join(folder,'events.sqlite');
  try { fs.writeFileSync(`${file}-wal`,'recoverybytes'); assert.throws(() => new EcosystemStore(file),/recovery files/); assert.equal(fs.readFileSync(`${file}-wal`,'utf8'),'recoverybytes'); assert.equal(fs.existsSync(file),false); }
  finally { fs.rmSync(folder,{recursive:true,force:true}); }
  const store = new EcosystemStore(); try { const claims={iss:'news',jti:'nonce-1',exp:Math.floor(Date.now()/1000)+30}; store.consumeNonce(claims); assert.throws(() => store.consumeNonce(claims),/fresh workload/); } finally { store.close(); }
});
