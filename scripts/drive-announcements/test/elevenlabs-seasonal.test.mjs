import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {announcementPlan,generateRecordings,reviewRecordings,publishRecordings} from '../elevenlabs/workflow.mjs';
import {resolveVoiceSelection} from '../elevenlabs/configuration.mjs';
import {DEFAULT_VOICE_ID,VOICE_SETTINGS} from '../elevenlabs/api.mjs';
import {SEASONAL_LILLY_CATALOG} from '../elevenlabs/seasonal-catalog.mjs';
import {DRIVE_CELEBRATIONS} from '../../../packages/contracts/src/drive-seasonal.ts';
import {createHash} from 'node:crypto';
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
async function fixture(){const root=await fs.mkdtemp(path.join(os.tmpdir(),'drive-lilly-test-'));for(const app of ['drive-web','drive-driver-web']){const p=path.join(root,'apps',app,'public/drive-audio');await fs.mkdir(p,{recursive:true});await fs.writeFile(path.join(p,'manifest.json'),JSON.stringify({version:1,clips:{'system.test':{approved:true,provider:'elevenlabs',voiceId:DEFAULT_VOICE_ID}}}));}return root;}
function provider(calls){return async(url,options)=>{
 calls.push({url,method:options.method});
 if(options.method==='GET')return Response.json({voice_id:DEFAULT_VOICE_ID,name:'Fixture voice'});
 const input=JSON.parse(options.body);assert.deepEqual(input.voice_settings,VOICE_SETTINGS);assert.ok(Object.values(SEASONAL_LILLY_CATALOG).some(value=>value.text===input.text));
 const pcm=Buffer.alloc(24000);for(let i=0;i<pcm.length;i+=2)pcm.writeInt16LE(Math.round(Math.sin(i/20)*1000),i);
 return new Response(pcm,{headers:{'content-type':'audio/pcm'}});
};}
test('seasonal plan has exactly the 24 approved celebration identities and PDF draft scripts',()=>{
 const plan=announcementPlan('All',undefined,'seasonal');assert.equal(plan.count,24);assert.equal(new Set(plan.records.map(r=>r.text)).size,24);
 assert.deepEqual(plan.records.map(r=>r.id.replace('seasonal.','')),Array.from(DRIVE_CELEBRATIONS));assert.equal(plan.characters,1048);
 assert.match(SEASONAL_LILLY_CATALOG['seasonal.halloween'].text,/Happy Halloween/);assert.ok(announcementPlan('All').records.every(r=>!r.id.startsWith('seasonal.')));
});
test('installed voice is preserved; ambiguous manifests never silently choose another voice',async()=>{
 const root=await fixture();try{
  assert.equal((await resolveVoiceSelection({root})).voiceId,DEFAULT_VOICE_ID);
  const filename=path.join(root,'apps/drive-driver-web/public/drive-audio/manifest.json');await fs.writeFile(filename,JSON.stringify({version:1,clips:{different:{approved:true,provider:'elevenlabs',voiceId:'different_voice_123'}}}));
  await assert.rejects(resolveVoiceSelection({root}),/Cannot identify one/);
  assert.equal((await resolveVoiceSelection({root,voiceId:DEFAULT_VOICE_ID})).voiceId,DEFAULT_VOICE_ID);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
test('seasonal generation caches paid results, creates a review and never changes trip manifests',async()=>{
 const root=await fixture(),calls=[],fetchImpl=provider(calls),file=path.join(root,'apps/drive-web/public/drive-audio/manifest.json'),before=await fs.readFile(file);
 try{
  const input={root,catalog:'seasonal',only:'seasonal.halloween',key:'fixture-not-a-real-key',fetchImpl};
  const first=await generateRecordings(input);assert.equal(first.records[0].approved,false);assert.equal(first.records[0].provider,'elevenlabs');assert.equal(first.records[0].cached,false);
  const second=await generateRecordings(input);assert.equal(second.records[0].cached,true);assert.equal(calls.filter(c=>c.method==='POST').length,1);
  const reviewed=await reviewRecordings(input);assert.ok((await fs.stat(reviewed.previewPath)).size>44);
  assert.equal(sha(await fs.readFile(file)),sha(before));
  await assert.rejects(publishRecordings({...input,approve:true}),/cannot replace trip/);
  assert.equal(sha(await fs.readFile(file)),sha(before));
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
test('failed paid generation is not automatically retried or published',async()=>{
 const root=await fixture();let requests=0;
 try{await assert.rejects(generateRecordings({root,catalog:'seasonal',only:'seasonal.new-year',key:'fixture-not-a-real-key',fetchImpl:async(_url,options)=>{
  if(options.method==='GET')return Response.json({voice_id:DEFAULT_VOICE_ID,name:'Fixture'});requests++;return Response.json({detail:{status:'quota_exceeded',message:'Unavailable credits'}},{status:429});
 }}),/No automatic retry/);assert.equal(requests,1);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
