import test from 'node:test';
import assert from 'node:assert/strict';
import {createTracker,waitingWindow,preciseNear,AnnouncementQueue} from '../../../packages/drive-ui/src/announcements/core.mjs';
import {CATALOG,normalizePreferences} from '../../../packages/drive-ui/src/announcements/catalog.mjs';
const now=Date.parse('2026-11-05T12:00:00Z');
const iso=ms=>new Date(ms).toISOString();
function detail(status='MATCHING',values={}){return {ride:{id:'ride-a',status,driverUserId:null,createdAt:iso(now-1000),arrivedAt:null,riderNotifiedAt:null,...values},pricing:{waiting:{freeMinutes:5,perMinuteMinor:5000,capMinor:150000}},pickup:{latitude:4.8,longitude:7},dropoff:{latitude:4.9,longitude:7.1}};}
function arrived(values={}){return detail('DRIVER_ARRIVED',{driverUserId:'driver-a',arrivedAt:iso(now),riderNotifiedAt:iso(now),...values});}
const ids=events=>events.map(e=>e.id);
const point=(target,extra={})=>({...target,accuracyMeters:5,recordedAt:iso(now),...extra});

test('rider ride lifecycle emits once across duplicate polling',()=>{
 const t=createTracker({role:'RIDER'});
 assert.deepEqual(ids(t.update({detail:detail(),now})),['rider.searching']);
 assert.equal(t.update({detail:detail(),now:now+1000}).length,0);
 const d=detail('DRIVER_ASSIGNED',{driverUserId:'driver-a'});
 assert.deepEqual(ids(t.update({detail:d,now:now+2000})),['rider.driver_on_way']);
 assert.deepEqual(ids(t.update({detail:arrived(),now:now+3000})),['rider.arrived_5']);
 assert.equal(t.update({detail:arrived(),now:now+20000}).length,0);
 d.ride.status='IN_PROGRESS';assert.deepEqual(ids(t.update({detail:d,now:now+22000})),['rider.trip_started']);
 d.ride.status='COMPLETED';assert.deepEqual(ids(t.update({detail:d,now:now+23000})),['rider.trip_completed']);
 assert.equal(t.update({detail:d,now:now+24000}).length,0);
});
test('restoring old terminal rides and receipts is quiet',()=>{
 for(const role of ['RIDER','DRIVER'])for(const status of ['COMPLETED','CANCELLED']){
  const t=createTracker({role});const d=detail(status,{fareFundingStatus:'SETTLED',settledAt:iso(now)});
  const receipt={ride:d.ride,fare:{status:'SETTLED'}};
  assert.equal(t.update({detail:d,receipt,now}).length,0);assert.equal(t.update({detail:d,receipt,now:now+1000}).length,0);
 }
});
test('a restored in-progress trip never announces a fresh start',()=>{
 assert.equal(createTracker({role:'RIDER'}).update({detail:detail('IN_PROGRESS'),now}).length,0);
});
test('reassignment speaks vehicle check and no duplicate on-way alert',()=>{
 const t=createTracker({role:'RIDER'});t.update({detail:detail('DRIVER_ASSIGNED',{driverUserId:'driver-a'}),now});
 assert.deepEqual(ids(t.update({detail:detail('DRIVER_ASSIGNED',{driverUserId:'driver-b'}),now:now+1000})),['rider.driver_changed']);
});
test('re-matching is announced only after an assigned driver disappears',()=>{
 const t=createTracker({role:'RIDER'});t.update({detail:detail('DRIVER_ASSIGNED',{driverUserId:'driver-a'}),now});
 assert.deepEqual(ids(t.update({detail:detail('MATCHING'),now:now+1000})),['rider.replacement_search']);
});
test('waiting clock starts after both arrival and rider notification',()=>{
 const d=arrived({riderNotifiedAt:iso(now+120000)});
 assert.equal(waitingWindow(d,now),null);
 assert.equal(waitingWindow(d,now+120000).remaining,300000);
 assert.equal(waitingWindow(arrived({riderNotifiedAt:null}),now),null);
});
test('latest policy announces five minutes, accepted seven-minute quotes keep seven',()=>{
 const d=arrived();assert.equal(createTracker({role:'RIDER'}).update({detail:d,now})[0].id,'rider.arrived_5');
 d.pricing.waiting.freeMinutes=7;
 assert.equal(createTracker({role:'RIDER'}).update({detail:d,now})[0].id,'rider.arrived_7');
});
test('delayed arrival observation never promises a fresh five-minute allowance',()=>{
 const t=createTracker({role:'RIDER'}),events=t.update({detail:arrived(),now:now+120000});
 assert.deepEqual(ids(events),['rider.arrived']);assert.ok(!events[0].text.includes('five'));
});
test('one minute and authorized waiting announcements occur at the correct boundary',()=>{
 const t=createTracker({role:'RIDER'}),d=arrived({waitingReservedMinor:5000});
 t.update({detail:d,now});assert.equal(t.update({detail:d,now:now+239999}).length,0);
 assert.deepEqual(ids(t.update({detail:d,now:now+240000})),['rider.one_minute']);
 assert.equal(t.update({detail:d,now:now+299999}).length,0);
 assert.deepEqual(ids(t.update({detail:d,now:now+300000})),['rider.waiting_charges']);
 assert.equal(t.update({detail:d,now:now+400000}).length,0);
});
test('unapproved waiting never claims that a charge has started',()=>{
 const events=createTracker({role:'RIDER'}).update({detail:arrived(),now:now+300000});
 assert.deepEqual(ids(events),['rider.waiting_authorization']);assert.ok(!events[0].text.includes('charges now apply'));
});
test('waiting preferences silence reminders but preserve the arrival alert',()=>{
 const t=createTracker({role:'RIDER'}),settings={waitingAlerts:false};
 assert.deepEqual(ids(t.update({detail:arrived(),now,settings})),['rider.arrived_5']);
 assert.equal(t.update({detail:arrived(),now:now+240000,settings}).length,0);
 assert.equal(t.update({detail:arrived(),now:now+300000,settings}).length,0);
});
test('persisted event keys suppress arrival replay after refresh',()=>{
 const first=createTracker({role:'RIDER'}).update({detail:arrived(),now});
 assert.equal(createTracker({role:'RIDER',seen:first.map(e=>e.key)}).update({detail:arrived(),now:now+1000}).length,0);
});
test('malformed or missing waiting timestamps cannot start a countdown',()=>{
 for(const values of [{arrivedAt:'broken'},{riderNotifiedAt:null},{arrivedAt:iso(now+60000)}])
  assert.equal(createTracker({role:'RIDER'}).update({detail:arrived(values),now}).length,0);
 const d=arrived();d.pricing.waiting.freeMinutes=-1;assert.equal(waitingWindow(d,now),null);
});
test('driver offers respect their expiry and the ride request preference',()=>{
 const offer={id:'offer-a',expiresAt:iso(now+12000)},t=createTracker({role:'DRIVER'});
 const event=t.update({offer,now})[0];assert.equal(event.id,'driver.new_request');
 assert.equal(t.update({offer,now:now+1000}).length,0);assert.equal(t.relevant(event,now+12001),false);
 assert.equal(createTracker({role:'DRIVER'}).update({offer,now:now+13000}).length,0);
 assert.equal(createTracker({role:'DRIVER'}).update({offer,now,settings:{rideRequests:false}}).length,0);
});
test('driver at-pickup announcement requires confirmed API arrival',()=>{
 const t=createTracker({role:'DRIVER'});
 assert.equal(t.update({detail:detail('DRIVER_ASSIGNED',{driverUserId:'d'}),now}).length,0);
 assert.deepEqual(ids(t.update({detail:arrived(),now})),['driver.at_pickup']);
});
test('GPS hints require precise recent points and never alter trip status',()=>{
 const d=detail('DRIVER_ASSIGNED',{driverUserId:'d'}),t=createTracker({role:'DRIVER'});
 assert.deepEqual(ids(t.update({detail:d,now,point:point(d.pickup)})),['driver.reached_pickup']);
 assert.equal(d.ride.status,'DRIVER_ASSIGNED');
 for(const extra of [{stale:true},{mocked:true},{accuracyMeters:50},{accuracyMeters:-1},{recordedAt:iso(now-31000)},{recordedAt:iso(now+6000)},{latitude:NaN}])
  assert.equal(preciseNear(point(d.pickup,extra),d.pickup,now,20),false);
});
test('destination hints are quiet on stale GPS and use completion PIN without reading it',()=>{
 const d=detail('IN_PROGRESS'),t=createTracker({role:'RIDER'});t.update({detail:d,now});
 assert.equal(t.update({detail:d,now,point:point(d.dropoff,{stale:true})}).length,0);
 assert.deepEqual(ids(t.update({detail:d,now,point:point(d.dropoff)})),['rider.approaching_destination','rider.completion_pin']);
});
test('driver destination changes are spoken once per confirmed coordinate change',()=>{
 const d=detail('IN_PROGRESS'),t=createTracker({role:'DRIVER'});t.update({detail:d,now});
 d.dropoff={latitude:4.91,longitude:7.11};assert.deepEqual(ids(t.update({detail:d,now:now+1000})),['driver.destination_changed']);
 assert.equal(t.update({detail:d,now:now+2000}).length,0);
});
test('payment announcements require a settled matching receipt after a live completion',()=>{
 const t=createTracker({role:'DRIVER'}),d=detail('IN_PROGRESS');t.update({detail:d,now});
 d.ride.status='COMPLETED';assert.deepEqual(ids(t.update({detail:d,now})),['driver.trip_completed']);
 const receipt={ride:{...d.ride,fareFundingStatus:'SETTLED',settledAt:iso(now)},fare:{status:'HELD'}};
 assert.equal(t.update({detail:d,receipt,now}).length,0);
 receipt.fare.status='SETTLED';assert.deepEqual(ids(t.update({detail:d,receipt,now})),['driver.payment_received']);
 assert.equal(t.update({detail:d,receipt,now}).length,0);
});
test('earnings preference silences payment speech',()=>{
 const t=createTracker({role:'DRIVER'}),d=detail('IN_PROGRESS');t.update({detail:d,now});d.ride.status='COMPLETED';
 const receipt={ride:{...d.ride,fareFundingStatus:'SETTLED',settledAt:iso(now)},fare:{status:'SETTLED'}};
 assert.deepEqual(ids(t.update({detail:d,receipt,now,settings:{earningsUpdates:false}})),['driver.trip_completed']);
});
test('successful cancellation survives clearing the active ride immediately',()=>{
 const t=createTracker({role:'RIDER'}),d=detail('MATCHING');t.update({detail:d,now});d.ride.status='CANCELLED';
 const event=t.update({detail:d,now})[0];t.update({detail:null,now});assert.equal(t.relevant(event,now+1000),true);
});
test('stale pending ride/offer events become irrelevant after a newer state',()=>{
 const t=createTracker({role:'RIDER'}),d=arrived(),event=t.update({detail:d,now})[0];
 d.ride.status='IN_PROGRESS';t.update({detail:d,now:now+1000});assert.equal(t.relevant(event,now+1001),false);
 const q=createTracker({role:'DRIVER'}),o={id:'o',expiresAt:iso(now+10000)},oe=q.update({offer:o,now})[0];
 q.update({detail:detail('DRIVER_ASSIGNED'),now});assert.equal(q.relevant(oe,now),false);
});
test('expired full-allowance and one-minute prompts cannot play late',()=>{
 const t=createTracker({role:'RIDER'}),d=arrived();const a=t.update({detail:d,now})[0];
 assert.equal(t.relevant(a,now+16000),false);const one=t.update({detail:d,now:now+240000})[0];assert.equal(t.relevant(one,now+300000),false);
});
test('preferences are normalized and cannot silently exceed device volume',()=>{
 assert.deepEqual(normalizePreferences({voice:false,sounds:true,volume:5}),{voice:false,sounds:true,volume:1});
 assert.equal(normalizePreferences({volume:NaN}).volume,.7);assert.equal(normalizePreferences(null).voice,true);
});
test('catalog contains fixed scripts and no codes, balances, addresses or placeholders',()=>{
 for(const [id,item] of Object.entries(CATALOG)){
  assert.ok(!/[{}]|\d{4,}/.test(item.text),id);assert.ok(item.text.length<=350,id);assert.ok(!/your (balance|pin is)|\+234/i.test(item.text),id);
 }
});
const event=(key,priority=50,extra={})=>({key,id:key,priority,expiresAt:Date.now()+60000,...extra});
test('queue waits for audio enablement, sorts priority and drops expired items',async()=>{
 const played=[],q=new AnnouncementQueue(async e=>{played.push(e.key);});q.enqueue(event('low',10));q.enqueue(event('arrival',90));q.enqueue(event('stale',100,{expiresAt:0}));
 assert.equal(played.length,0);q.setEnabled(true);await q.whenIdle();assert.deepEqual(played,['arrival','low']);
});
test('queue serializes overlapping calls and suppresses duplicated event keys',async()=>{
 let active=0,max=0;const played=[],q=new AnnouncementQueue(async e=>{max=Math.max(max,++active);await new Promise(resolve=>setTimeout(resolve,3));played.push(e.key);active--;});
 q.enqueue(event('a'));q.enqueue(event('b'));q.enqueue(event('a'));q.setEnabled(true);await q.whenIdle();assert.equal(max,1);assert.deepEqual(played,['a','b']);
});
test('arrival interrupts low-priority navigation without voice overlap',async()=>{
 const played=[];let began;const started=new Promise(resolve=>began=resolve);
 const q=new AnnouncementQueue((e,signal)=>{played.push(e.key);if(e.key==='nav')return new Promise(resolve=>{signal.addEventListener('abort',()=>{played.push('stopped');resolve();},{once:true});began();});return Promise.resolve();});
 q.setEnabled(true);q.enqueue(event('nav',10,{navigation:true}));await started;q.enqueue(event('arrival',90));await q.whenIdle();assert.deepEqual(played,['nav','stopped','arrival']);
});
test('queue drops obsolete items, survives errors, and clears on sign-out',async()=>{
 const played=[],errors=[],q=new AnnouncementQueue(async e=>{played.push(e.key);if(e.key==='bad')throw Error('missing recording');},{onError:e=>errors.push(e.message)});
 q.enqueue(event('obsolete',50,{valid:()=>false}));q.enqueue(event('bad'));q.enqueue(event('good'));q.setEnabled(true);await q.whenIdle();assert.deepEqual(played,['bad','good']);assert.equal(errors.length,1);
 q.setEnabled(false);q.enqueue(event('cancelled'));q.clear();q.setEnabled(true);await q.whenIdle();assert.equal(played.length,2);
});
test('a newer API state cancels active stale speech and removes queued obsolete events',async()=>{
 let relevant=true,started,stopped=false;const began=new Promise(resolve=>started=resolve),q=new AnnouncementQueue((e,signal)=>new Promise(resolve=>{signal.addEventListener('abort',()=>{stopped=true;resolve();},{once:true});started();}));
 q.setEnabled(true);q.enqueue(event('old-request',85,{valid:()=>relevant}));await began;relevant=false;q.revalidate();await q.whenIdle();assert.equal(stopped,true);
});
test('pickup PIN reminder is triggered by showing the code, never reads the code, and does not replay',()=>{
 const t=createTracker({role:'RIDER'}),d=arrived();t.update({detail:d,now});
 const events=t.update({detail:d,now:now+1000,pinShown:true});assert.deepEqual(ids(events),['rider.pickup_pin']);assert.ok(!/\d/.test(events[0].text));assert.equal(t.update({detail:d,now:now+2000,pinShown:true}).length,0);
});
test('no-driver announcement requires an explicit authoritative unavailable result',()=>{
 const d=detail('MATCHING'),t=createTracker({role:'RIDER'});t.update({detail:d,now});assert.equal(t.update({detail:d,now:now+600000}).length,0);
 d.matchingStatus='UNAVAILABLE';assert.deepEqual(ids(t.update({detail:d,now:now+600001})),['rider.no_driver']);
});
