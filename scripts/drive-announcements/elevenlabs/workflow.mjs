import fs from 'node:fs/promises';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {CATALOG} from '../../../packages/drive-ui/src/announcements/catalog.mjs';
import {SEASONAL_LILLY_CATALOG} from './seasonal-catalog.mjs';
import {pcmToWav,validateWav} from '../wav.mjs';
import {DEFAULT_VOICE_ID,DEFAULT_MODEL,VOICE_SETTINGS,validateSelection,getVoice,generatePCM,validatePCM} from './api.mjs';
import {hash,readOrNull,safeTarget,applyPlan} from './storage.mjs';

const clean=bytes=>bytes.toString('utf8').replace(/^\uFEFF/,'');
const reviewRoot='scripts/drive-announcements/elevenlabs/review';
const scopes=new Set(['Rider','Driver','All']);
export function announcementPlan(scope='All',only,catalog='trip'){
 if(!scopes.has(scope))throw Error('Choose scope Rider, Driver or All.');
 if(!['trip','seasonal'].includes(catalog))throw Error('Choose catalogue trip or seasonal.');
 const records=Object.entries(catalog==='seasonal'?SEASONAL_LILLY_CATALOG:CATALOG).filter(([id,item])=>item.text&&(only?id===only:catalog==='seasonal'||scope==='All'||id==='system.test'||id.startsWith(scope.toLowerCase()+'.'))).map(([id,item])=>({id,text:item.text}));
 if(!records.length)throw Error('No approved spoken announcement matches that selection.');
 return{scope,catalog,records,count:records.length,characters:records.reduce((sum,r)=>sum+r.text.length,0),...(catalog==='seasonal'?{scriptsStatus:'PDF draft scripts; recordings require listening and Operations approval'}:{})};
}
function selection(voiceId=DEFAULT_VOICE_ID,model=DEFAULT_MODEL){validateSelection(voiceId,model);return{voiceId,model};}
function fingerprint(record,config){return hash(Buffer.from(JSON.stringify({...record,...config,settings:VOICE_SETTINGS})));}
function relativeDirectory(config){return reviewRoot+'/'+config.voiceId+'/'+config.model;}
async function withLock(root,operation){
 const file=await safeTarget(root,reviewRoot+'/.generation.lock');await fs.mkdir(path.dirname(file),{recursive:true});let handle;
 try{handle=await fs.open(file,'wx');}
 catch(error){
  if(error.code!=='EEXIST')throw error;
  const previous=await fs.readFile(file);let record;try{record=JSON.parse(clean(previous));}catch{throw Error('An unreadable ElevenLabs generation lock exists. Close other generation tasks before removing '+file);}
  let stale=false;if(Number.isSafeInteger(record.pid)&&record.pid>0)try{process.kill(record.pid,0);}catch(error){stale=error.code==='ESRCH';}
  if(!stale)throw Error('Another ElevenLabs generation/publish task may still be running. No request was sent.');
  if(!(await fs.readFile(file)).equals(previous))throw Error('The ElevenLabs generation lock changed. Try again.');
  await fs.unlink(file);handle=await fs.open(file,'wx');
 }
 const token=randomUUID();await handle.writeFile(JSON.stringify({pid:process.pid,token}));
 try{return await operation();}
 finally{await handle.close();try{const current=JSON.parse(clean(await fs.readFile(file)));if(current.token===token)await fs.unlink(file);}catch{/* A failed cleanup leaves a visible lock instead of risking a second paid request. */}}
}
async function atomicFile(root,relative,bytes){
 const destination=await safeTarget(root,relative),old=await readOrNull(destination);
 if(old){if(!old.equals(bytes))throw Error('A conflicting generated recording already exists: '+relative);return;}
 await fs.mkdir(path.dirname(destination),{recursive:true});const temp=destination+'.'+randomUUID()+'.tmp';
 try{await fs.writeFile(temp,bytes,{flag:'wx'});await fs.rename(temp,destination);}finally{await fs.rm(temp,{force:true});}
}
async function cached(root,record,config){
 const identity=fingerprint(record,config),relative=relativeDirectory(config)+'/'+identity+'.json',bytes=await readOrNull(await safeTarget(root,relative));
 if(!bytes)return null;
 let value;try{value=JSON.parse(clean(bytes));}catch{throw Error('An ElevenLabs review record is damaged. No replacement was generated.');}
 if(value.id!==record.id||value.text!==record.text||value.voiceId!==config.voiceId||value.model!==config.model||value.fingerprint!==identity||value.provider!=='elevenlabs'||JSON.stringify(value.settings)!==JSON.stringify(VOICE_SETTINGS)||!/^el-[a-z0-9-]+-[a-f0-9]{12}\.wav$/.test(value.file)||!/^[a-f0-9]{64}$/.test(value.sha256))throw Error('An ElevenLabs review record differs from the approved script or voice settings.');
 const wavPath=await safeTarget(root,relativeDirectory(config)+'/'+value.file),wav=await fs.readFile(wavPath);
 if(hash(wav)!==value.sha256)throw Error('An ElevenLabs recording checksum changed. No replacement was generated.');
 const duration=validateWav(wav);validatePCM(wav.subarray(44));
 if(duration<0.2||duration>18.5)throw Error('The reviewed voice recording is too short or long.');
 return{...value,wavPath,metadataPath:await safeTarget(root,relative),cached:true};
}
async function generateOne(root,record,config,options){
 const existing=await cached(root,record,config);if(existing)return existing;
 const pcm=await generatePCM({...options,...config,text:record.text}),wav=pcmToWav(pcm),sha256=hash(wav),file='el-'+record.id.replace(/[._]/g,'-')+'-'+sha256.slice(0,12)+'.wav',identity=fingerprint(record,config);
 const metadata={provider:'elevenlabs',...record,...config,settings:VOICE_SETTINGS,fingerprint:identity,file,sha256,durationSeconds:validateWav(wav),approved:false,createdAt:new Date().toISOString()};
 await atomicFile(root,relativeDirectory(config)+'/'+file,wav);
 await atomicFile(root,relativeDirectory(config)+'/'+identity+'.json',Buffer.from(JSON.stringify(metadata,null,2)+'\n'));
 return{...metadata,wavPath:await safeTarget(root,relativeDirectory(config)+'/'+file),metadataPath:await safeTarget(root,relativeDirectory(config)+'/'+identity+'.json'),cached:false};
}
export async function generateRecordings({root,scope='All',only,catalog='trip',voiceId=DEFAULT_VOICE_ID,model=DEFAULT_MODEL,key,fetchImpl,progress=()=>{}}){
 root=await fs.realpath(root);const config=selection(voiceId,model),plan=announcementPlan(scope,only,catalog);
 return withLock(root,async()=>{
  const voice=await getVoice({key,fetchImpl,voiceId}),records=[];
  for(const record of plan.records){const result=await generateOne(root,record,config,{key,fetchImpl});records.push(result);progress(record.id,result.cached);}
  return{...plan,...config,voiceName:voice.name,records};
 });
}
export async function reviewRecordings({root,scope='All',only,catalog='trip',voiceId=DEFAULT_VOICE_ID,model=DEFAULT_MODEL}){
 root=await fs.realpath(root);const config=selection(voiceId,model),plan=announcementPlan(scope,only,catalog),records=[];
 for(const record of plan.records){const value=await cached(root,record,config);if(!value)throw Error('Generate the missing recording before review/publish: '+record.id);records.push(value);}
 const pcm=[];for(const record of records){pcm.push((await fs.readFile(record.wavPath)).subarray(44));pcm.push(Buffer.alloc(24000));}
 const combined=pcmToWav(Buffer.concat(pcm)),relative=relativeDirectory(config)+'/review-'+hash(combined).slice(0,12)+'.wav';await atomicFile(root,relative,combined);
 return{...plan,...config,records,previewPath:await safeTarget(root,relative),reviewDirectory:await safeTarget(root,relativeDirectory(config))};
}
export async function publishRecordings({root,scope='All',only,catalog='trip',voiceId=DEFAULT_VOICE_ID,model=DEFAULT_MODEL,approve=false,write}={}){
 if(catalog!=='trip')throw Error('Seasonal recordings must be reviewed and approved through Operations seasonal audio. They cannot replace trip announcements.');
 if(!approve)throw Error('Listen to the generated recordings, then explicitly approve publication. No app audio was changed.');
 root=await fs.realpath(root);
 return withLock(root,async()=>{
  const reviewed=await reviewRecordings({root,scope,only,voiceId,model}),changes=[];
  for(const app of ['drive-web','drive-driver-web']){
   const appRoot=await safeTarget(root,'apps/'+app);if(!(await fs.stat(appRoot)).isDirectory())throw Error('The existing '+app+' app was not found.');
   const prefix='apps/'+app+'/public/drive-audio/',manifestFile=await safeTarget(root,prefix+'manifest.json'),original=await readOrNull(manifestFile);
   let manifest={version:1,clips:{}};if(original)try{manifest=JSON.parse(clean(original));}catch{throw Error('An existing Drive audio manifest is invalid. No audio was changed.');}
   if(manifest.version!==1||!manifest.clips||Array.isArray(manifest.clips)||typeof manifest.clips!=='object')throw Error('An existing Drive audio manifest is invalid. No audio was changed.');
   const next={...manifest,clips:{...manifest.clips}};
   for(const record of reviewed.records){
    const relative=prefix+record.file,old=await readOrNull(await safeTarget(root,relative)),bytes=await fs.readFile(record.wavPath);
    if(old&&!old.equals(bytes))throw Error('A different file occupies a generated audio filename. No audio was changed.');
    if(!old)changes.push({path:relative,original:null,next:bytes});
    next.clips[record.id]={file:record.file,text:record.text,sha256:record.sha256,approved:true,provider:'elevenlabs',voiceId,model};
   }
   let encoded=JSON.stringify(next,null,2)+'\n';if(original?.toString('utf8').includes('\r\n'))encoded=encoded.replace(/\n/g,'\r\n');if(original?.toString('utf8').startsWith('\uFEFF'))encoded='\uFEFF'+encoded;
   const bytes=Buffer.from(encoded);if(!original||!original.equals(bytes))changes.push({path:prefix+'manifest.json',original,next:bytes});
  }
  // Preflight the complete batch before the first file or either manifest changes.
  const result=await applyPlan({root,changes},{...(write?{write}: {})});
  return{...result,published:reviewed.count,voiceId,model};
 });
}
