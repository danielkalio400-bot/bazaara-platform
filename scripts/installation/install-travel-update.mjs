import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
// Both existing integrations preflight before either writes project files.
for(const script of ['install-auto-btune.mjs','install-booking.mjs']){
 const check=spawnSync(process.execPath,[path.join(root,'scripts','installation',script),'--check'],{cwd:root,stdio:'inherit'});
 if(check.status!==0)process.exit(check.status||1);
}
if(process.argv.includes('--check'))process.exit(0);
for(const script of ['install-auto-btune.mjs','install-booking.mjs']){
 const update=spawnSync(process.execPath,[path.join(root,'scripts','installation',script)],{cwd:root,stdio:'inherit'});
 if(update.status!==0)process.exit(update.status||1);
}
const file=path.join(root,'package.json'),pkg=JSON.parse(fs.readFileSync(file,'utf8'));
pkg.scripts={...pkg.scripts,'dev:travel':'node scripts/runtime/run-travel.mjs development','start:travel':'node scripts/runtime/run-travel.mjs production'};
fs.writeFileSync(file,JSON.stringify(pkg,null,2)+'\n');
const lockFile=path.join(root,'package-lock.json');
if(fs.existsSync(lockFile)){
 const lock=JSON.parse(fs.readFileSync(lockFile,'utf8'));
 for(const app of ['auto-web','booking-web','baztune-web']){const rel='apps/'+app,current=JSON.parse(fs.readFileSync(path.join(root,rel,'package.json'),'utf8'));if(lock.packages?.[rel])lock.packages[rel]={...lock.packages[rel],version:current.version,dependencies:current.dependencies};}
 fs.writeFileSync(lockFile,JSON.stringify(lock,null,2)+'\n');
}
console.log('Auto 0.6, Booking 0.3 and BTune 0.2 integrated. Workspace keeps port 3021.');
