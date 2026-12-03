import assert from 'node:assert/strict';
import test from 'node:test';
import {subscribeToDriveSeason} from '../../packages/drive-ui/src/seasonal-subscription.ts';
import {DRIVE_SEASONAL_DESIGN,driveSeasonalVariables} from '../../packages/contracts/src/drive-seasonal-design.ts';
import {DRIVE_CELEBRATIONS} from '../../packages/contracts/src/drive-seasonal.ts';

function browser(t){
 const originals={window:globalThis.window,document:globalThis.document,sessionStorage:globalThis.sessionStorage};
 const memory=new Map();
 globalThis.window=new EventTarget();globalThis.document=new EventTarget();document.visibilityState='visible';
 globalThis.sessionStorage={getItem:key=>memory.get(key)??null,setItem:(key,value)=>memory.set(key,value),removeItem:key=>memory.delete(key)};

 t.mock.timers.enable({apis:['Date','setTimeout','setInterval'],now:new Date('2026-10-31T21:00:00Z')});
 return {memory,restore:()=>Object.assign(globalThis,originals)};
}
const release={id:'NG:2026-10-31:halloween',version:1,event:'halloween',market:'NG',localDate:'2026-10-31',priority:0,state:'APPROVED'};
const flush=()=>new Promise(resolve=>setImmediate(resolve));

test('cached release survives offline, then authoritative withdrawal clears cache',async t=>{
 const {memory,restore}=browser(t),updates=[];let result={release};
 const stop=subscribeToDriveSeason(async()=>result,value=>updates.push(value));t.after(()=>{stop();restore();});await flush();
 assert.equal(updates.at(-1).event,'halloween');
 window.dispatchEvent(new Event('offline'));assert.equal(updates.at(-1).event,'halloween');assert.equal(memory.size,1);
 result={release:null};window.dispatchEvent(new Event('online'));await flush();
 assert.equal(updates.at(-1),null);assert.equal(memory.size,0);
});
test('cached themes expire at local midnight without network and malformed cache fails safely',async t=>{
 const {memory,restore}=browser(t);memory.set('bazaara:drive-season:v1:public','{invalid');
 let last;const stop=subscribeToDriveSeason(async()=>({release}),value=>last=value);t.after(()=>{stop();restore();});await flush();
 assert.equal(last.event,'halloween');
 document.visibilityState='hidden';t.mock.timers.tick(2*3600000);
 assert.equal(last,null);assert.equal(memory.size,0);
});
test('unmounted reader cannot publish a late network result',async t=>{
 const {restore}=browser(t);let resolve;const updates=[];
 const stop=subscribeToDriveSeason(()=>new Promise(done=>resolve=done),value=>updates.push(value));
 stop();restore();const count=updates.length;resolve({release});await flush();assert.equal(updates.length,count);
});
test('all event token palettes provide readable accent text',()=>{
 function lum(hex){const channels=hex.slice(1).match(/../g).map(s=>parseInt(s,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return channels[0]*.2126+channels[1]*.7152+channels[2]*.0722;}
 for(const event of DRIVE_CELEBRATIONS){
  const design=DRIVE_SEASONAL_DESIGN[event];const ratio=(lum(design.onAccent)+.05)/(lum(design.accent)+.05);
  assert.ok(ratio>=4.5,event+' button contrast '+ratio);
  assert.ok((lum(design.background)+.05)/(lum(design.accent)+.05)>=4.5,event+' label contrast');
  assert.equal(Object.keys(driveSeasonalVariables(event)).length,4);
 }
 assert.deepEqual(driveSeasonalVariables('invalid'),{});
});
test('reconnect supersedes a stuck publication read instead of waiting for it',async t=>{
 const {restore}=browser(t),updates=[];let firstResolve,calls=0;
 const stop=subscribeToDriveSeason(()=>++calls===1?new Promise(r=>firstResolve=r):Promise.resolve({release:null}),v=>updates.push(v));t.after(()=>{stop();restore();});
 window.dispatchEvent(new Event('online'));await flush();assert.equal(calls,2);assert.equal(updates.at(-1),null);firstResolve({release});await flush();assert.equal(updates.at(-1),null);
});
test('a hanging request times out and a later poll recovers',async t=>{
 const {restore}=browser(t);let calls=0,last;
 const stop=subscribeToDriveSeason(()=>++calls===1?new Promise(()=>{}):Promise.resolve({release}),v=>last=v);t.after(()=>{stop();restore();});
 t.mock.timers.tick(5001);await flush();t.mock.timers.tick(30000);await flush();assert.equal(last.event,'halloween');
});
test('persistent publication survives a new subscription but another tab can clear it',async t=>{
 const {restore}=browser(t),original=globalThis.localStorage,memory=new Map();globalThis.localStorage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)};
 let last,stop=subscribeToDriveSeason(async()=>({release}),v=>last=v);await flush();stop();
 stop=subscribeToDriveSeason(async()=>{throw Error('offline');},v=>last=v);t.after(()=>{stop();if(original===undefined)delete globalThis.localStorage;else globalThis.localStorage=original;restore();});await flush();assert.equal(last.event,'halloween');
 memory.clear();const event=new Event('storage');Object.assign(event,{key:'bazaara:drive-season:v1:public',newValue:null});window.dispatchEvent(event);await flush();assert.equal(last,null);
});
test('native foreground reconciliation replaces the last cached assignment',async t=>{
 const {restore}=browser(t);let result={release},last;
 const stop=subscribeToDriveSeason(async()=>result,v=>last=v);t.after(()=>{stop();restore();});await flush();assert.equal(last.event,'halloween');
 window.__DRIVE_FOREGROUND__=false;const hidden=new Event('bazaara-drive:audio-visibility');Object.assign(hidden,{detail:{active:false}});window.dispatchEvent(hidden);
 result={release:null};window.__DRIVE_FOREGROUND__=true;const visible=new Event('bazaara-drive:audio-visibility');Object.assign(visible,{detail:{active:true}});window.dispatchEvent(visible);await flush();assert.equal(last,null);
});
