import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { products } from '../../workspace-web/lib/products.ts';
import { registry, launchIds, launchEditions, filterApps, productURL } from '../lib/app-registry.ts';
import { readOverview, telemetryState } from '../lib/overview.ts';
import { operationsDirectory, directoryAreas } from '../lib/operations-directory.ts';
import { illustrativeRevenueScenario } from '../../../services/platform-api/src/operations/revenue-scenario.ts';

test('the Operations directory exposes the thirteen approved records in document order', () => {
  const ids = ['shopping','drive','wallet','food','grocery','logistics','business','analytics','operations','admin','bazsend','bazcut','business-premium-analytics'];
  assert.deepEqual(operationsDirectory.map(app => app.id), ids);
  assert.equal(operationsDirectory[0].name, 'Shopping + Marketplace');
  assert.deepEqual(new Set(directoryAreas.flatMap(area => area.apps)), new Set(ids));
  assert.ok(registry.some(app => app.id === 'marketplace'));
  assert.ok(products.some(app => app.id === 'marketplace'));
});

test('the scenario matches the approved directory and exact published totals', () => {
  assert.deepEqual(illustrativeRevenueScenario.rows.map(row => row.application), operationsDirectory.slice(0,10).map(app => app.name));
  assert.deepEqual(illustrativeRevenueScenario.monthly, { nigeria: 137.31, ghana: 27.46, combined: 164.77 });
  assert.equal(illustrativeRevenueScenario.combinedAnnual, 1977.24);
});

test('the original registry contains exactly the Workspace 90 with no omitted or duplicate IDs',()=>{
  assert.equal(registry.length,90);assert.equal(new Set(registry.map(app=>app.id)).size,90);
  assert.deepEqual(registry.map(app=>app.id),products.map(app=>app.id));
  for(const id of ['gov','events','support','sign','authenticator','video','keyboard','voice','tfm','bazforum'])assert.ok(registry.some(app=>app.id===id));
});
test('only the approved launch apps are Available; all other apps are Coming soon',()=>{
  const expected=['workspace','bazid','bmail','bchat','drive','shopping','wallet','grocery','food','logistics','analytics','admin','business','operations','bazsend','bazcut'];
  assert.deepEqual([...launchIds].sort(),expected.sort());
  assert.equal(filterApps('','All','available').length,16);assert.equal(filterApps('','All','coming-soon').length,74);
  assert.equal(launchEditions.length,1);assert.equal(launchEditions[0].name,'Business Premium Analytics');assert.equal(launchEditions[0].parentId,'analytics');
  assert.equal(launchIds.size+launchEditions.length,17);
  for(const app of registry)assert.equal(app.availability,expected.includes(app.id)?'available':'coming-soon');
});
test('coming-soon apps do not expose a launcher even when a deployed URL is configured',()=>{
  const weather=registry.find(app=>app.id==='weather');
  assert.equal(productURL(weather,{}, {hostname:'localhost',protocol:'http:'}), '');
  assert.equal(productURL(weather,{weather:'https://weather.example/'}, {hostname:'localhost',protocol:'http:'}), '');
});
test('search supports names, IDs, multiword purpose and combined availability/category filters',()=>{
  assert.equal(filterApps('bchat')[0].id,'bchat');assert.equal(filterApps('Business Premium Analytics')[0].id,'analytics');assert.equal(filterApps('phone').some(app=>app.id==='phone'),true);
  assert.deepEqual(filterApps('NoSuchBazaaraApp'),[]);assert.equal(filterApps('app marketplace','Platform & Infrastructure','coming-soon')[0].id,'bazstore');
  assert.equal(filterApps('grocery','All','available')[0].id,'grocery');assert.equal(filterApps('grocery','All','coming-soon').length,0);
});
test('app URLs use the local hostname and Workspace base; hosted origins need explicit URLs',()=>{
  const chat=registry.find(app=>app.id==='bchat');const workspace=registry.find(app=>app.id==='workspace');
  assert.equal(productURL(chat,{}, {hostname:'127.0.0.1',protocol:'http:'}),'http://127.0.0.1:3013/');
  assert.equal(productURL(workspace,{}, {hostname:'192.168.1.4',protocol:'http:'}),'http://192.168.1.4:3021/');
  assert.equal(productURL(chat,{}, {hostname:'[::1]',protocol:'http:'}),'http://[::1]:3013/');
  assert.equal(productURL(chat,{}, {hostname:'operations.example',protocol:'https:'}),'');
  assert.equal(productURL(chat,{bchat:'https://chat.example/'}, {hostname:'operations.example',protocol:'https:'}),'https://chat.example/');
  assert.equal(productURL(chat,{bchat:'javascript:alert(1)'},{hostname:'operations.example',protocol:'https:'}),'');
  assert.equal(productURL(chat,{bchat:'https://user:password@chat.example/'},{hostname:'operations.example',protocol:'https:'}),'');
});
test('all source manifests exist and the two corrected launcher ports agree',()=>{
  for(const app of registry)if(app.manifest)assert.ok(fs.existsSync(new URL(`../../../${app.manifest}`,import.meta.url)),app.id);
  const logistics=JSON.parse(fs.readFileSync(new URL('../../logistics-web/package.json',import.meta.url)));
  assert.equal(logistics.scripts.dev,'next dev -p 3008');assert.equal(logistics.scripts.start,'next start -p 3008');
  const chat=JSON.parse(fs.readFileSync(new URL('../../bchat-web/package.json',import.meta.url)));
  const chatPort=chat.scripts.dev.match(/-p (\d+)/)[1];assert.equal(new URL(products.find(app=>app.id==='bchat').href).port,chatPort);
});
const sample={generatedAt:'2026-10-29T12:00:00Z',totals:{users:10,organizations:5,merchants:4},workload:{shoppingOpen:2,groceryOpen:3,foodOpen:4,pharmacyOpen:0,driveOpen:5,logisticsOpen:6,supportOpen:7,riskOpen:8},finance:{payFundingPending:1,payWithdrawalsPending:2,businessSettlementsPending:3,loanApplicationsPending:4}};
test('unavailable and malformed overview data never becomes a zero or healthy snapshot',()=>{
  for(const value of [null,{}, {generatedAt:'invalid'}, {...sample,workload:{}},{...sample,totals:{...sample.totals,users:-1}},{...sample,finance:{...sample.finance,payFundingPending:'0'}}])assert.equal(readOverview(value),null);
  assert.deepEqual(readOverview(sample),sample);
  const now=Date.parse(sample.generatedAt);assert.equal(telemetryState(null,'',now),'unknown');assert.equal(telemetryState(sample,'',now+30000),'current');assert.equal(telemetryState(sample,'',now+46000),'stale');assert.equal(telemetryState(sample,'disconnected',now),'stale');assert.equal(telemetryState(sample,'',now-6000),'stale');
});
