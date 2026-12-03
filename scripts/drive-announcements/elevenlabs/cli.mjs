import path from 'node:path';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {DEFAULT_VOICE_ID,DEFAULT_MODEL,listVoices,validateSelection,diagnoseVoice} from './api.mjs';
import {announcementPlan,generateRecordings,reviewRecordings,publishRecordings} from './workflow.mjs';
import {resolveVoiceSelection} from './configuration.mjs';
try{
 const {values}=parseArgs({options:{root:{type:'string'},action:{type:'string',default:'plan'},catalog:{type:'string',default:'trip'},scope:{type:'string',default:'All'},only:{type:'string'},voice:{type:'string'},model:{type:'string'},approve:{type:'boolean'}}});
 const [major,minor]=process.versions.node.split('.').map(Number);if(major<22||major===22&&minor<13)throw Error('Use Node 22.13 or later. Detected '+process.versions.node+'.');
 const root=path.resolve(values.root||path.join(path.dirname(fileURLToPath(import.meta.url)),'../../..'));
 const environment=path.join(root,'.env');if(existsSync(environment))process.loadEnvFile(environment);
 if(!['trip','seasonal'].includes(values.catalog))throw Error('Choose catalogue trip or seasonal.');
 const selected=values.action==='voices'?null:await resolveVoiceSelection({root,voiceId:values.voice||process.env.ELEVENLABS_VOICE_ID,model:values.model||process.env.ELEVENLABS_MODEL_ID||DEFAULT_MODEL});
 const options={root,scope:values.scope,only:values.only,catalog:values.catalog,voiceId:selected?.voiceId,model:selected?.model};let result;
 switch(values.action){
  case 'configuration':result={...selected,catalog:values.catalog,keyAvailable:typeof process.env.ELEVENLABS_API_KEY==='string'&&Boolean(process.env.ELEVENLABS_API_KEY.trim())};break;
  case 'plan':result={...announcementPlan(values.scope,values.only,values.catalog),...selected};break;
  case 'voices':result=await listVoices({key:process.env.ELEVENLABS_API_KEY});break;
  case 'diagnose':result=await diagnoseVoice({...options,key:process.env.ELEVENLABS_API_KEY});break;
  case 'sample':result=await generateRecordings({...options,only:values.only||(values.catalog==='seasonal'?'seasonal.halloween':'rider.arrived_5'),key:process.env.ELEVENLABS_API_KEY});break;
  case 'generate':result=await generateRecordings({...options,key:process.env.ELEVENLABS_API_KEY});break;
  case 'review':result=await reviewRecordings(options);break;
  case 'publish':result=await publishRecordings({...options,approve:values.approve===true});break;
  default:throw Error('Choose action configuration, plan, voices, diagnose, sample, generate, review or publish.');
 }
 console.log(JSON.stringify(result,null,2));
}catch(error){console.error(error.message);process.exitCode=1;}
