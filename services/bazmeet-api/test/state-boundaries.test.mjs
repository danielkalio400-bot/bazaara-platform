import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MeetingStore } from '../src/store.mjs';

function fixture(t) {
 const directory=mkdtempSync(join(tmpdir(),'bmeet-boundaries-'));
 const store=new MeetingStore(join(directory,'rooms.sqlite'));
 t.after(()=>{store.close();rmSync(directory,{recursive:true,force:true});});
 return store;
}

test('removal cannot be bypassed by leaving, and closed participants lose active media/host permissions',t=>{
 const store=fixture(t),meeting=store.create('host',{title:'Boundary test'});
 store.join(meeting.code,'host',{displayName:'Host',camera:true,microphone:true});
 const guest=store.join(meeting.code,'guest:guest',{displayName:'Guest',camera:true,microphone:true});
 store.action(meeting.code,'host',{action:'admit',participantId:guest.self.id});
 store.action(meeting.code,'guest:guest',{action:'hand',raised:true});
 store.action(meeting.code,'host',{action:'remove',participantId:guest.self.id});
 const removed=store.action(meeting.code,'guest:guest',{action:'leave'});
 assert.equal(removed.self.status,'REMOVED');
 assert.equal(removed.self.camera,false);assert.equal(removed.self.microphone,false);assert.equal(removed.self.handRaised,false);
 assert.deepEqual(removed.permissions,{host:false,owner:false,share:false});
 assert.throws(()=>store.join(meeting.code,'guest:guest',{displayName:'Trying again'}),/removed/);
 store.action(meeting.code,'host',{action:'end'});
 const ended=store.snapshot(meeting.code,'host');
 assert.equal(ended.meeting.status,'ENDED');assert.equal(ended.self.status,'LEFT');
 assert.equal(ended.self.camera,false);assert.equal(ended.self.microphone,false);
 assert.deepEqual(ended.permissions,{host:false,owner:false,share:false});
 assert.equal(store.action(meeting.code,'guest:guest',{action:'leave'}).self.status,'REMOVED');
});

test('partial host policies and participant consent preserve unrelated fields and cross-room targets stay isolated',t=>{
 const store=fixture(t),meeting=store.create('host',{title:'Policy test'}),other=store.create('other-host',{title:'Other room'});
 store.join(meeting.code,'host',{displayName:'Host'});store.join(other.code,'other-host',{displayName:'Other host'});
 const waiting=store.join(meeting.code,'guest:guest',{displayName:'Guest',camera:true,microphone:true,recordingConsent:true,transcriptionConsent:true});
 const deviceOff=store.action(meeting.code,'guest:guest',{action:'media',camera:false,microphone:false});
 assert.equal(deviceOff.self.status,'WAITING');assert.equal(deviceOff.participants.length,1);
 assert.equal(deviceOff.self.camera,false);assert.equal(deviceOff.self.microphone,false);
 assert.throws(()=>store.action(meeting.code,'guest:guest',{action:'reaction',emoji:'👍'}),/admitted/);
 store.action(meeting.code,'host',{action:'reaction',emoji:'👏'});
 assert.deepEqual(store.snapshot(meeting.code,'guest:guest').reactions,[]);
 assert.throws(()=>store.action(other.code,'other-host',{action:'admit',participantId:waiting.self.id}),/not found/);
 store.action(meeting.code,'host',{action:'settings',chatEnabled:false,sharePolicy:'HOSTS'});
 const changed=store.action(meeting.code,'host',{action:'settings',waitingRoom:false});
 assert.equal(changed.meeting.settings.chatEnabled,false);assert.equal(changed.meeting.settings.sharePolicy,'HOSTS');
 assert.equal(changed.meeting.waitingRoom,false);
 // Existing waiting requests still require an explicit host decision.
 assert.equal(store.snapshot(meeting.code,'guest:guest').self.status,'WAITING');
 const newcomer=store.join(meeting.code,'newcomer',{displayName:'New arrival'});
 assert.equal(newcomer.self.status,'ADMITTED');assert.equal(newcomer.permissions.share,false);
 store.action(meeting.code,'host',{action:'admit',participantId:waiting.self.id});
 assert.equal(store.snapshot(meeting.code,'guest:guest').reactions[0].emoji,'👏');
 assert.throws(()=>store.action(meeting.code,'guest:guest',{action:'reaction',emoji:'<script>'}),/supported reaction/);
 const withdrawn=store.action(meeting.code,'guest:guest',{action:'consent',recordingConsent:false});
 assert.equal(withdrawn.self.recordingConsent,false);assert.equal(withdrawn.self.transcriptionConsent,true);
 assert.throws(()=>store.action(meeting.code,'guest:guest',{action:'consent',participantId:changed.self.id,recordingConsent:'true'}),/must be true or false/);
 assert.equal(store.snapshot(meeting.code,'host').self.recordingConsent,false);
 assert.throws(()=>store.action(meeting.code,'newcomer',{action:'chat',message:'Blocked'}),/disabled/);
 assert.equal(store.snapshot(meeting.code,'guest:guest').messages.length,0);
});

test('malformed input fails without creating rooms or partially mutating participant state',t=>{
 const store=fixture(t);
 for(const invalid of [null,[],false,'room'])assert.throws(()=>store.create('host',invalid),/JSON object/);
 assert.equal(store.list('host').length,0);
 assert.throws(()=>store.create('host',{title:'Bad room',waitingRoom:'false'}),/must be true or false/);
 const meeting=store.create('host',{title:'Valid room'});
 assert.throws(()=>store.join(meeting.code,'host',{displayName:'Host',camera:'true'}),/must be true or false/);
 assert.throws(()=>store.snapshot(meeting.code,'host'),/Join/);
 const host=store.join(meeting.code,'host',{displayName:'Host',camera:true,recordingConsent:true});
 for(const invalid of [null,[],false])assert.throws(()=>store.action(meeting.code,'host',invalid),/JSON object/);
 assert.throws(()=>store.action(meeting.code,'host',{action:'settings',sharePolicy:'ANYONE',chatEnabled:false}),/valid screen-sharing/);
 assert.equal(store.snapshot(meeting.code,'host').meeting.settings.chatEnabled,true);
 store.action(meeting.code,'host',{action:'hand',raised:true});
 store.action(meeting.code,'host',{action:'leave'});
 const rejoined=store.join(meeting.code,'host',{displayName:'Host again'});
 assert.equal(rejoined.self.id,host.self.id);assert.equal(rejoined.self.handRaised,false);
 assert.equal(rejoined.self.recordingConsent,false);assert.equal(rejoined.self.camera,false);
});
