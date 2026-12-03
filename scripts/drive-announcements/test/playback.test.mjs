import {createHash} from 'node:crypto';
import {pcmToWav} from '../wav.mjs';
import test,{afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {createBrowserPlayer,validateManifest} from '../../../packages/drive-ui/src/announcements/browser.mjs';
import {CATALOG} from '../../../packages/drive-ui/src/announcements/catalog.mjs';
const recordingBytes=pcmToWav(Buffer.alloc(24000,12)),recordingHash=createHash('sha256').update(recordingBytes).digest('hex');
const originals={Audio:globalThis.Audio,fetch:globalThis.fetch,speechSynthesis:globalThis.speechSynthesis,SpeechSynthesisUtterance:globalThis.SpeechSynthesisUtterance};
afterEach(()=>{for(const[k,v]of Object.entries(originals)){if(v===undefined)delete globalThis[k];else globalThis[k]=v;}});
function setup(manifest={version:1,clips:{}},{failedAudio=false}={}){
 const calls=[];
 globalThis.fetch=async url=>String(url).endsWith('manifest.json')?Response.json(manifest):new Response(recordingBytes,{headers:{'content-type':'audio/wav'}});
 globalThis.Audio=class{
  setAttribute(){} removeAttribute(){} pause(){calls.push('pause');}load(){}
  play(){calls.push(this.src);if(failedAudio)return Promise.reject(Error('no audio'));queueMicrotask(()=>this.onended?.());return Promise.resolve();}
 };
 globalThis.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};
 globalThis.speechSynthesis={getVoices:()=>[],speak:utterance=>{calls.push('speech:'+utterance.text);queueMicrotask(()=>utterance.onend?.());},cancel:()=>calls.push('speech-stop')};
 return calls;
}
const event={...CATALOG['rider.arrived_5'],id:'rider.arrived_5',key:'arrival',expiresAt:Date.now()+30000};
const validClip={file:'rider-arrived-5.wav',text:event.text,sha256:recordingHash,approved:true,provider:'elevenlabs',voiceId:'approved_lilly_voice'};
test('cue precedes device speech and no cloud service is called',async()=>{
 const calls=setup();const p=createBrowserPlayer({getPreferences:()=>({voice:true,sounds:true,volume:.7})});
 assert.equal(await p.play(event,new AbortController().signal),true);
 assert.deepEqual(calls.filter(x=>x!=='pause'),['/drive-audio/cues/arrival.wav','speech:'+event.text]);p.dispose();
});
test('approved matching recording is preferred to the device voice',async()=>{
 const calls=setup({version:1,clips:{'rider.arrived_5':validClip}}),p=createBrowserPlayer({getPreferences:()=>({voice:true,sounds:false})});
 await p.play(event,new AbortController().signal);assert.equal(calls.length,1);assert.match(calls[0],/^blob:/);p.dispose();
});
test('unapproved or altered scripts never activate recorded playback',()=>{
 for(const change of [{provider:'unreviewed'},{voiceId:''},{approved:false},{text:'a different script'},{file:'../escape.wav'},{file:'https://elsewhere/clip.wav'},{sha256:'invalid'}])
  assert.deepEqual(validateManifest({version:1,clips:{'rider.arrived_5':{...validClip,...change}}}),{});
 assert.deepEqual(validateManifest({version:2,clips:{'rider.arrived_5':validClip}}),{});
});
test('sound and voice controls operate independently',async()=>{
 const calls=setup();let preferences={voice:false,sounds:true,volume:.7};const p=createBrowserPlayer({getPreferences:()=>preferences});
 await p.play(event,new AbortController().signal);assert.deepEqual(calls,['/drive-audio/cues/arrival.wav']);calls.length=0;
 preferences={voice:true,sounds:false,volume:.7};await p.play(event,new AbortController().signal);assert.deepEqual(calls,['speech:'+event.text]);p.dispose();
});
test('muted and zero-volume preferences do not start any audio',async()=>{
 const calls=setup();let preferences={voice:false,sounds:false,volume:.7};const p=createBrowserPlayer({getPreferences:()=>preferences});
 assert.equal(await p.play(event,new AbortController().signal),false);
 preferences={voice:true,sounds:true,volume:0};assert.equal(await p.play(event,new AbortController().signal),false);assert.equal(calls.length,0);p.dispose();
});
test('an unavailable cue does not prevent the phone speech fallback',async()=>{
 const calls=setup(undefined,{failedAudio:true}),p=createBrowserPlayer({getPreferences:()=>({voice:true,sounds:true})});
 assert.equal(await p.play(event,new AbortController().signal),true);assert.ok(calls.includes('speech:'+event.text));p.dispose();
});
test('an obsolete event can finish its cue without speaking stale information',async()=>{
 const calls=setup(),p=createBrowserPlayer({getPreferences:()=>({voice:true,sounds:true})});
 await p.play({...event,valid:()=>false},new AbortController().signal);assert.ok(!calls.some(x=>x.startsWith('speech:')));p.dispose();
});
test('native speech resolves on completion and serial cancellation stops it',async()=>{
 setup();let stopped=0,started;const began=new Promise(resolve=>started=resolve);
 const p=createBrowserPlayer({getPreferences:()=>({voice:true,sounds:false}),nativeSpeak:()=>{started();return new Promise(()=>{});},nativeStop:async()=>{stopped++;}});
 const abort=new AbortController(),playing=p.play(event,abort.signal);await began;abort.abort();await assert.rejects(playing,{name:'AbortError'});assert.equal(stopped,1);p.dispose();
});
test('the reusable audio element is unlocked from a user interaction',async()=>{
 const calls=setup(),p=createBrowserPlayer({getPreferences:()=>({voice:true,sounds:true})});
 assert.equal(await p.unlock(),true);assert.equal(calls[0],'/drive-audio/cues/silence.wav');p.dispose();
});

test('the installed original Lilly trip-start plays before the clearly identified safety supplement',async()=>{
 const oldText='Your trip has started. Enjoy your ride with Bazaara.',calls=setup({version:1,clips:{'rider.trip_started':{...validClip,text:oldText}}}),statuses=[];
 const p=createBrowserPlayer({getPreferences:()=>({voice:true,sounds:false}),onStatus:text=>statuses.push(text)});await p.play({...CATALOG['rider.trip_started'],id:'rider.trip_started',key:'started'},new AbortController().signal);
 assert.match(calls[0],/^blob:/);assert.equal(calls[1],'speech:Make sure you put on your seat belts for road safety.');assert.match(statuses.join(' '),/Lilly recording played/);p.dispose();
});
test('modified recording bytes use an explicitly labelled fallback',async()=>{
 const calls=setup({version:1,clips:{'rider.arrived_5':{...validClip,sha256:'0'.repeat(64)}}}),statuses=[],p=createBrowserPlayer({getPreferences:()=>({voice:true,sounds:false}),onStatus:text=>statuses.push(text)});
 await p.play(event,new AbortController().signal);assert.ok(calls.some(v=>v.startsWith('speech:')));assert.ok(!calls.some(v=>v.startsWith('blob:')));assert.match(statuses.join(' '),/Lilly recording unavailable/);p.dispose();
});
test('verified Lilly bytes remain usable offline in the active player',async()=>{
 const calls=setup({version:1,clips:{'rider.arrived_5':validClip}}),p=createBrowserPlayer({getPreferences:()=>({voice:true,sounds:false})});await p.play(event,new AbortController().signal);globalThis.fetch=async()=>{throw Error('offline');};await p.play({...event,key:'next'},new AbortController().signal);assert.equal(calls.filter(v=>v.startsWith('blob:')).length,2);assert.ok(!calls.some(v=>v.startsWith('speech:')));p.dispose();
});
