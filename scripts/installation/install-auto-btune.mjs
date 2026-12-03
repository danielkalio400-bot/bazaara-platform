import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const scriptChanges={
 'dev:auto-btune':'node scripts/runtime/run-auto-btune.mjs development',
 'start:auto-btune':'node scripts/runtime/run-auto-btune.mjs production',
 'build:btune':'npm run build --workspace=@bazaara/baztune-web',
 'start:btune':'npm run start --workspace=@bazaara/baztune-web',
 'typecheck:btune':'npm run typecheck --workspace=@bazaara/baztune-web',
 'test:btune':'npm run test --workspace=@bazaara/baztune-web',
 'test:auto-btune':'npm run test:auto && npm run test:btune'
};
const read=rel=>JSON.parse(fs.readFileSync(path.join(root,rel),'utf8'));
const manifest=read('package.json');if(!Array.isArray(manifest.workspaces)||!manifest.workspaces.includes('apps/*'))throw Error('Select the Bazaara platform project root.');
for(const [folder,name,port] of [['auto-web','@bazaara/auto-web',3056],['baztune-web','@bazaara/baztune-web',3015]]){
 const app=read('apps/'+folder+'/package.json');if(app.name!==name||!String(app.scripts.start).includes('-p '+port))throw Error('Unexpected '+folder+' project or port.');
}
if(process.argv.includes('--check')){console.log('Auto and BTune integration preflight passed.');process.exit(0);}
manifest.scripts={...manifest.scripts,...scriptChanges};fs.writeFileSync(path.join(root,'package.json'),JSON.stringify(manifest,null,2)+'\n');
const lockFile=path.join(root,'package-lock.json');if(fs.existsSync(lockFile)){
 const lock=read('package-lock.json');if(lock.packages)for(const name of ['auto-web','baztune-web']){const rel='apps/'+name,current=read(rel+'/package.json');if(lock.packages[rel])lock.packages[rel]={...lock.packages[rel],version:current.version,dependencies:current.dependencies};}
 fs.writeFileSync(lockFile,JSON.stringify(lock,null,2)+'\n');
}
console.log('Auto 0.6 and BTune 0.2 integrated. Existing scripts and service addresses were preserved.');
