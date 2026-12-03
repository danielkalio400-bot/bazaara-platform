import assert from 'node:assert/strict';
import test from 'node:test';
import { appConnections, auditAppConnections, BAZAARA_APP_CONNECTIONS } from '../../packages/contracts/src/app-connections.ts';
import { registry } from '../../apps/operations-web/lib/app-registry.ts';
import { operationsDirectory } from '../../apps/operations-web/lib/operations-directory.ts';

test('each owner-specified row has exactly its directed connections', () => {
  const expected = [
    ['shopping','wallet logistics business operations admin analytics'],
    ['drive','wallet operations admin analytics'],
    ['wallet','shopping drive food grocery logistics business operations admin analytics'],
    ['food','wallet logistics business operations admin analytics'],
    ['grocery','wallet logistics business operations admin analytics'],
    ['logistics','shopping food grocery wallet business operations admin analytics'],
    ['business','shopping food grocery logistics wallet operations admin analytics business-premium-analytics'],
    ['analytics','shopping drive wallet food grocery logistics business operations admin business-premium-analytics'],
    ['operations','drive shopping wallet food grocery logistics business analytics admin bazsend bazcut'],
    ['bazsend','business wallet bazcut operations admin'],
    ['bazcut','bazsend wallet business operations admin'],
    ['business-premium-analytics','business shopping food grocery logistics wallet analytics operations admin'],
  ];
  for (const [id, targets] of expected) {
    assert.deepEqual(appConnections(id, []), targets.split(' '), id);
    assert.deepEqual(operationsDirectory.find(app => app.id === id).connections, targets.split(' '), id);
  }
  assert.equal(Object.keys(BAZAARA_APP_CONNECTIONS).length,13);
});

test('Admin covers the complete catalogue and follows additions without self connections', () => {
  const catalogue = registry.map(app=>app.id);
  const all = appConnections('admin', [...catalogue,'future-app','future-app']);
  for (const id of [...catalogue,'business-premium-analytics','future-app'].filter(id=>id!=='admin')) assert.ok(all.includes(id),id);
  assert.equal(all.includes('admin'),false);
  assert.equal(new Set(all).size,all.length);
});

test('audit identifies extras and missing entries using existing product aliases', () => {
  assert.deepEqual(auditAppConnections('Drive',['pay','operations','admin','pharmacy'],[]),{missing:['analytics'],extra:['pharmacy']});
  assert.deepEqual(appConnections('BSend',[]),appConnections('bazsend',[]));
  assert.deepEqual(appConnections('Business Premium Analytics',[]),appConnections('business-premium-analytics',[]));
  assert.deepEqual(appConnections('unknown',[]),[]);
});
