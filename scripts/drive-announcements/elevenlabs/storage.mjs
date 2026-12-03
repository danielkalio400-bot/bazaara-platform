import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
export const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
export async function readOrNull(file){try{return await fs.readFile(file);}catch(error){if(error.code==='ENOENT')return null;throw error;}}
export async function safeTarget(root,relative){
 if(!/^[\w./-]+$/.test(relative)||path.isAbsolute(relative)||relative.split('/').some(p=>!p||p==='.'||p==='..'))throw Error('Invalid fix path.');
 let current=root;for(const part of relative.split('/')){current=path.join(current,part);try{if((await fs.lstat(current)).isSymbolicLink())throw Error('Refusing a linked fix target: '+relative);}catch(error){if(error.code!=='ENOENT')throw error;}}
 return path.join(root,relative);
}
export async function applyPlan(plan,{write=fs.writeFile}={}){
 if(!plan.changes.length)return{changed:0,backup:null};
 for(const change of plan.changes){const file=await safeTarget(plan.root,change.path),current=await readOrNull(file);if(Boolean(current)!==Boolean(change.original)||current&&hash(current)!==hash(change.original))throw Error('Source changed after preflight: '+change.path+'. No project files changed.');}
 const name='backups/drive-elevenlabs-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomUUID().slice(0,8),backup=await safeTarget(plan.root,name),entries=[];
 for(const change of plan.changes){if(change.original){const file=path.join(backup,change.path);await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,change.original);}entries.push({path:change.path,created:!change.original,before:change.original?hash(change.original):null,after:hash(change.next)});}
 await fs.mkdir(backup,{recursive:true});await fs.writeFile(path.join(backup,'restore-manifest.json'),JSON.stringify({version:1,entries},null,2)+'\n');
 const touched=[];
 try{for(const change of plan.changes){const file=path.join(plan.root,change.path);await fs.mkdir(path.dirname(file),{recursive:true});touched.push(change);await write(file,change.next);}}
 catch(error){const failures=[];for(const change of touched.reverse()){try{const file=path.join(plan.root,change.path);if(change.original)await fs.writeFile(file,change.original);else await fs.rm(file,{force:true});}catch{failures.push(change.path);}}throw Error(failures.length?'Write failed; restore these files from '+backup+': '+failures.join(', '):'Write failed; all touched project files were restored. '+error.message);}
 return{changed:plan.changes.length,backup};
}
