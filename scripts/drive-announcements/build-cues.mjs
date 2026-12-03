import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {CUE_NOTES} from '../../packages/drive-ui/src/announcements/catalog.mjs';
import {pcmToWav,synthesizeCue} from './wav.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
for(const app of ['drive-web','drive-driver-web']){
 const dir=path.join(root,'apps',app,'public/drive-audio/cues');await mkdir(dir,{recursive:true});
 for(const [id,notes] of Object.entries(CUE_NOTES))await writeFile(path.join(dir,id+'.wav'),synthesizeCue(notes));
 await writeFile(path.join(dir,'silence.wav'),pcmToWav(Buffer.alloc(2400)));
}
console.log('Built eight original Drive notification cues for rider and driver web.');
