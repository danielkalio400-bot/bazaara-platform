import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {normalizeSeasonalAudio,seasonalRecordingAllowed,seasonalRecordingBlob,seasonalPublicationFresh} from '../../../packages/drive-ui/src/announcements/seasonal.mjs';
import {AnnouncementQueue} from '../../../packages/drive-ui/src/announcements/core.mjs';
test('Halloween has no assumed night window or automatic startling effect',()=>{
 const p={voice:true,effects:true,scary:true},clip={event:'halloween',kind:'EFFECT'};
 assert.deepEqual(normalizeSeasonalAudio(null),{voice:false,effects:false,scary:false});for(const hour of [0,5,6,12,18,23])assert.equal(seasonalRecordingAllowed(clip,p,hour),false);
 const gentle={...clip,playbackPolicy:{usage:'NOTIFICATION',scary:false,nightOnly:true,startHour:20,endHour:5}};
 for(const hour of [20,23,0,4])assert.equal(seasonalRecordingAllowed(gentle,p,hour),true);for(const hour of [5,6,18,19])assert.equal(seasonalRecordingAllowed(gentle,p,hour),false);
 assert.equal(seasonalRecordingAllowed({...gentle,playbackPolicy:{...gentle.playbackPolicy,usage:'PREVIEW',scary:true}},p,23),false);
});
test('invalid or stale publication times cannot authorize playback',()=>{
 for(const checkedAt of ['', 'invalid',new Date(Date.now()-16000).toISOString(),new Date(Date.now()+6000).toISOString()])assert.equal(seasonalPublicationFresh({checkedAt}),false);assert.equal(seasonalPublicationFresh({checkedAt:new Date().toISOString()}),true);
});
test('modified or invalid seasonal recording bytes never become playable',async()=>{
 const b=Buffer.alloc(44);b.write('RIFF');b.write('WAVE',8);
 const clip={data:b.toString('base64'),sha256:createHash('sha256').update(b).digest('hex'),kind:'GREETING',event:'drivers-day'};
 assert.equal((await seasonalRecordingBlob(clip)).type,'audio/wav');
 await assert.rejects(seasonalRecordingBlob({...clip,sha256:'0'.repeat(64)}),/integrity/);
 await assert.rejects(seasonalRecordingBlob({...clip,data:'https://invalid.test/'}),/Invalid/);
});
test('safe reconciliation retries an invalidated seasonal clip without duplicating successful playback',async()=>{
 let valid=false,plays=0;const q=new AnnouncementQueue(async()=>{plays++;return true;}),e={id:'seasonal',key:'one',category:'seasonal',priority:5,expiresAt:Date.now()+5000,valid:()=>valid};
 q.enqueue(e);q.revalidate();valid=true;q.enqueue(e);q.setEnabled(true);await q.whenIdle();assert.equal(plays,1);q.enqueue(e);await q.whenIdle();assert.equal(plays,1);
});
test('urgent trip announcements interrupt a seasonal recording',async()=>{
 let started;const ready=new Promise(resolve=>started=resolve);let interrupted=false;
 const q=new AnnouncementQueue((e,s)=>e.category==='seasonal'?new Promise(resolve=>{s.addEventListener('abort',()=>{interrupted=true;resolve(false);});started();}):Promise.resolve(true));
 q.setEnabled(true);q.enqueue({key:'season',category:'seasonal',priority:5,expiresAt:Date.now()+5000});await ready;q.enqueue({key:'arrival',category:'waiting',priority:90,expiresAt:Date.now()+5000});await q.whenIdle();assert.equal(interrupted,true);
});

test('navigation immediately interrupts optional seasonal playback',async()=>{let start;const began=new Promise(r=>start=r);let aborted=false;const q=new AnnouncementQueue((e,s)=>e.category==='seasonal'?new Promise(resolve=>{s.addEventListener('abort',()=>{aborted=true;resolve(false);});start();}):Promise.resolve(true));q.setEnabled(true);q.enqueue({key:'season',category:'seasonal',priority:5,expiresAt:Date.now()+1000});await began;q.enqueue({key:'nav',category:'navigation',navigation:true,priority:10,expiresAt:Date.now()+1000});await q.whenIdle();assert.equal(aborted,true);});
