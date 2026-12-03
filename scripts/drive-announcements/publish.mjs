import {readFile,writeFile,mkdir,copyFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {CATALOG} from '../../packages/drive-ui/src/announcements/catalog.mjs';
import {transcriptMatches} from './realtime.mjs';
import {validateWav} from './wav.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const {values}=parseArgs({options:{from:{type:'string'},only:{type:'string'},approve:{type:'boolean'}}});
if(!values.approve){console.error('Listen to the staged recordings, then pass --approve to publish the reviewed voices.');process.exit(2);}
const directory=path.resolve(values.from||path.join(root,'.drive-announcement-review'));
const selected=[];
for(const filename of await readdir(directory)){
 if(!filename.endsWith('.json'))continue;
 const record=JSON.parse(await readFile(path.join(directory,filename),'utf8'));
 if(values.only&&record.id!==values.only)continue;
 if(!Object.hasOwn(CATALOG,record.id)||record.text!==CATALOG[record.id].text||!transcriptMatches(record.text,record.transcript)||!record.transcriptMatches||!/^[a-z0-9-]+\.wav$/.test(record.file))throw Error('Recording script or transcript is invalid: '+filename);
 const file=path.join(directory,record.file),bytes=await readFile(file);
 if(createHash('sha256').update(bytes).digest('hex')!==record.sha256)throw Error('Recording checksum changed: '+filename);
 const seconds=validateWav(bytes);if(seconds<.2||seconds>30)throw Error('Recording duration is invalid: '+filename);
 selected.push({record,file});
}
if(!selected.length)throw Error('No matching recordings to publish.');
for(const app of ['drive-web','drive-driver-web']){
 const output=path.join(root,'apps',app,'public/drive-audio');await mkdir(output,{recursive:true});
 let manifest={version:1,clips:{}};try{manifest=JSON.parse(await readFile(path.join(output,'manifest.json'),'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
 if(manifest.version!==1||!manifest.clips||typeof manifest.clips!=='object')throw Error('Invalid existing voice manifest.');
 for(const {record,file} of selected){await copyFile(file,path.join(output,record.file));manifest.clips[record.id]={file:record.file,text:record.text,sha256:record.sha256,approved:true};}
 const temp=path.join(output,'manifest.json.new');await writeFile(temp,JSON.stringify(manifest,null,2)+'\n');
 const {rename}=await import('node:fs/promises');await rename(temp,path.join(output,'manifest.json'));
}
console.log('Published '+selected.length+' reviewed recordings to rider and driver web. Restart the web apps to include them in a production build.');
