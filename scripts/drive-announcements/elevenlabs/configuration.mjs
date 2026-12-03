import fs from 'node:fs/promises';
import {validateSelection,DEFAULT_MODEL} from './api.mjs';
import {safeTarget} from './storage.mjs';
export async function resolveVoiceSelection({root,voiceId,model=DEFAULT_MODEL}){
 if(voiceId){validateSelection(voiceId,model);return {voiceId,model,voiceSource:'explicit configuration'};}
 const voices=new Set();
 for(const app of ['drive-web','drive-driver-web']){
  const filename=await safeTarget(root,'apps/'+app+'/public/drive-audio/manifest.json');let value;
  try{value=JSON.parse((await fs.readFile(filename,'utf8')).replace(/^\uFEFF/,''));}catch(error){if(error.code==='ENOENT')continue;throw Error('An installed Drive audio manifest could not be read. No replacement voice was selected.');}
  if(value.version!==1||!value.clips||Array.isArray(value.clips)||typeof value.clips!=='object')throw Error('An installed audio manifest is invalid. No replacement voice was selected.');
  for(const clip of Object.values(value.clips))if(clip?.approved===true&&clip.provider==='elevenlabs'&&clip.voiceId)voices.add(clip.voiceId);
 }
 if(voices.size!==1)throw Error('Cannot identify one existing Lilly voice. Set ELEVENLABS_VOICE_ID or pass --voice explicitly; no alternate voice was selected.');
 const installed=[...voices][0];validateSelection(installed,model);return {voiceId:installed,model,voiceSource:'existing approved Rider/Driver manifests'};
}
