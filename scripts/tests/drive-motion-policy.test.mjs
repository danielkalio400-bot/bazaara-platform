import test from 'node:test';
import assert from 'node:assert/strict';
import {DRIVE_CELEBRATIONS} from '../../packages/contracts/src/drive-seasonal.ts';
import {openingSymbolHue} from '../../packages/drive-ui/src/opening-brand.ts';
import {motionAllowed,playMotion} from '../../packages/drive-ui/src/motion-policy.ts';

test('motion follows OS, account preference and foreground state without delaying an action',()=>{
 const original={document:globalThis.document,window:globalThis.window};
 try{
  let reduced=false,local=false,calls=0,cancelled=0;
  globalThis.document={visibilityState:'visible',documentElement:{dataset:{}}};
  globalThis.window={matchMedia:()=>({matches:reduced})};
  const element={closest:()=>local?{}:null,animate:(frames,options)=>{calls++;assert.equal(options.duration,180);assert.equal(frames.at(-1).opacity,1);return{cancel:()=>cancelled++};}};
  assert.equal(motionAllowed(element),true);
  const cancel=playMotion(element,[{opacity:.8},{opacity:1}],{duration:180});assert.equal(calls,1);cancel();assert.equal(cancelled,1);
  for(const reason of ['os','account','local','background']){
   reduced=reason==='os';local=reason==='local';document.visibilityState=reason==='background'?'hidden':'visible';document.documentElement.dataset.driveReduced=String(reason==='account');
   assert.equal(motionAllowed(element),false,reason);playMotion(element,[],{duration:180})();assert.equal(calls,1,reason+' must not animate');
  }
 }finally{globalThis.document=original.document;globalThis.window=original.window;}
});
test('missing animation API leaves content and navigation available',()=>{
 const original={document:globalThis.document,window:globalThis.window};
 try{globalThis.document={visibilityState:'visible',documentElement:{dataset:{}}};globalThis.window={matchMedia:()=>({matches:false})};assert.doesNotThrow(()=>playMotion({closest:()=>null},[],{})());}
 finally{globalThis.document=original.document;globalThis.window=original.window;}
});

test('all 24 existing-symbol colour treatments are bounded and standard branding stays blue',()=>{
 assert.equal(openingSymbolHue(null),'0deg');
 for(const event of DRIVE_CELEBRATIONS){const hue=openingSymbolHue(event);assert.match(hue,/^-?\d+deg$/);assert.ok(Math.abs(parseInt(hue))<=360);}
 assert.notEqual(openingSymbolHue('drivers-day'),'0deg');
});
