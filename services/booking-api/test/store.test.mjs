import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {BookingStore,deliverPush,allowedPush} from '../src/store.mjs';
import {emptyData} from '../../../apps/booking-web/lib/sync.mjs';
const sub={endpoint:'https://fcm.googleapis.com/fcm/send/test-endpoint',keys:{p256dh:Buffer.concat([Buffer.from([4]),Buffer.alloc(64,1)]).toString('base64url'),auth:Buffer.alloc(16,2).toString('base64url')}};
const now=Date.now();
test('Account records and reminder schedules survive reopening the database',()=>{
  const folder=mkdtempSync(path.join(os.tmpdir(),'booking-db-')),filename=path.join(folder,'booking.sqlite');
  try{let store=new BookingStore(filename);const data=emptyData();data.favorites=['s1'];store.save('alice',0,data);store.addReminder('alice',{id:'r',title:'Pack bags',at:now+5000},now);store.close();store=new BookingStore(filename);assert.deepEqual(store.snapshot('alice').data.favorites,['s1']);assert.equal(store.reminders('alice')[0].title,'Pack bags');assert.equal(store.reminders('bob').length,0);store.close();}finally{rmSync(folder,{recursive:true,force:true});}
});
test('A due reminder enters the inbox and push queue once, with no trip data in push payload',async()=>{
  const store=new BookingStore(':memory:');try{store.subscribe('alice',sub);store.addReminder('alice',{id:'r',title:'Private itinerary',at:now+5000},now);assert.equal(store.due(now+4999),0);assert.equal(store.due(now+5000),1);assert.equal(store.due(now+6000),0);let sent=0;await deliverPush(store,async(s,payload)=>{assert.equal(s.endpoint,sub.endpoint);assert.doesNotMatch(payload,/Private itinerary|alice/);sent++;},now+6000);await deliverPush(store,async()=>sent++,now+7000);assert.equal(sent,1);assert.ok(store.reminders('alice')[0].fired);}finally{store.close();}
});
test('The reminder preference cancels queued push and prevents new schedules while paused',async()=>{
  const store=new BookingStore(':memory:');try{store.subscribe('alice',sub);store.addReminder('alice',{id:'r',title:'Plan',at:now+5000},now);store.due(now+5000);const data=emptyData();data.preferences.notifications=false;store.save('alice',0,data);let sent=0;await deliverPush(store,async()=>sent++,now+6000);assert.equal(sent,0);assert.throws(()=>store.addReminder('alice',{id:'r2',title:'Plan again',at:now+10000},now),/paused/);}finally{store.close();}
});
test('Push retries are bounded, leased and stop after endpoint expiry',async()=>{
  const store=new BookingStore(':memory:');try{store.subscribe('alice',sub);store.addReminder('alice',{id:'r',title:'Plan',at:now+5000},now);store.due(now+5000);let attempts=0;await deliverPush(store,async()=>{attempts++;throw Object.assign(Error('temporary'),{statusCode:503});},now+5000);await deliverPush(store,async()=>attempts++,now+5001);assert.equal(attempts,1);await deliverPush(store,async()=>{attempts++;throw Object.assign(Error('gone'),{statusCode:410});},now+35000);assert.equal(attempts,2);assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM subscriptions').get().n,0);assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM deliveries').get().n,0);}finally{store.close();}
});
test('Deleting a reminder removes pending delivery and cannot delete another account’s record',()=>{
  const store=new BookingStore(':memory:');try{store.subscribe('alice',sub);store.addReminder('alice',{id:'r',title:'Plan',at:now+5000},now);store.due(now+5000);store.deleteReminder('bob','r');assert.equal(store.reminders('alice').length,1);store.deleteReminder('alice','r');assert.equal(store.reminders('alice').length,0);assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM deliveries').get().n,0);}finally{store.close();}
});
test('Subscriptions cannot be reassigned or used for arbitrary server requests',()=>{
  const store=new BookingStore(':memory:');try{store.subscribe('alice',sub);assert.throws(()=>store.subscribe('bob',sub),/another account/);for(const endpoint of ['http://127.0.0.1/private','https://fcm.googleapis.com.evil.example/','https://evil.example/','https://user:pass@fcm.googleapis.com/','https://fcm.googleapis.com:444/'])assert.equal(allowedPush(endpoint),false,endpoint);}finally{store.close();}
});
test('Removing all browser subscriptions affects only the verified owner',()=>{
  const store=new BookingStore(':memory:');try{store.subscribe('alice',sub);store.subscribe('bob',{...sub,endpoint:sub.endpoint+'-bob'});store.unsubscribeAll('alice');assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM subscriptions WHERE owner=?').get('alice').n,0);assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM subscriptions WHERE owner=?').get('bob').n,1);assert.throws(()=>store.unsubscribe('bob',undefined),/Invalid/);}finally{store.close();}
});
