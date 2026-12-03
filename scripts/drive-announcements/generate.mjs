import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {CATALOG} from '../../packages/drive-ui/src/announcements/catalog.mjs';
import {DEFAULT_MODEL,generateRecording} from './realtime.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const {values}=parseArgs({options:{plan:{type:'boolean'},only:{type:'string'},voice:{type:'string',default:'marin'},output:{type:'string'},model:{type:'string',default:DEFAULT_MODEL},pronunciation:{type:'string',default:'bah-ZAA-rah'}}});
const entries=Object.entries(CATALOG).filter(([id,item])=>item.text&&(!values.only||id===values.only));
if(!entries.length)throw Error('No matching announcement. Use --plan to list script IDs.');
if(values.plan){console.log(JSON.stringify({model:values.model,voice:values.voice,recordings:entries.map(([id,item])=>({id,text:item.text})),published:false},null,2));process.exit(0);}
if(!process.env.OPENAI_API_KEY){console.error('OPENAI_API_KEY is not configured. Set it in this terminal, or run node --env-file=<private-env-file> scripts/drive-announcements/generate.mjs. Do not put it in EXPO_PUBLIC_ or NEXT_PUBLIC_ variables. No paid request was sent.');process.exit(2);}
let WebSocket;try{WebSocket=createRequire(import.meta.url)('ws');}catch{console.error('The project WebSocket dependency is missing. Run npm install from the project root first.');process.exit(2);}
const output=path.resolve(values.output||path.join(root,'.drive-announcement-review'));
await mkdir(output,{recursive:true});
let failures=0;
for(const [id,item] of entries){
 try{
  const result=await generateRecording({WebSocket,key:process.env.OPENAI_API_KEY,text:item.text,voice:values.voice,model:values.model,pronunciation:values.pronunciation});
  const hash=createHash('sha256').update(result.wav).digest('hex'),file=id.replaceAll('.','-').replaceAll('_','-')+'-'+hash.slice(0,12)+'.wav';
  await writeFile(path.join(output,file),result.wav);
  await writeFile(path.join(output,id+'.json'),JSON.stringify({id,text:item.text,transcript:result.transcript,transcriptMatches:result.matches,file,sha256:hash,model:values.model,voice:values.voice,approved:false,createdAt:new Date().toISOString()},null,2)+'\n');
  console.log(id+': '+(result.matches?'ready for listening review':'transcript differs; regenerate before publishing'));
 }catch(error){failures++;console.error(id+': '+error.message);}
}
console.log('Recordings are staged for review; app playback is unchanged. Review folder: '+output);
process.exitCode=failures?1:0;
