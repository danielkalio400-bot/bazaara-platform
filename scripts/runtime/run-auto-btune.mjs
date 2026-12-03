import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const mode=process.argv[2]==='production'?'production':'development';
const next=path.join(root,'node_modules/next/dist/bin/next');
if(!existsSync(next))throw Error('Run npm install in your Bazaara platform first.');
const children=[
 spawn(process.execPath,[path.join(root,'scripts/runtime/run-auto.mjs'),mode],{cwd:root,stdio:'inherit'}),
 spawn(process.execPath,[next,mode==='production'?'start':'dev','-p','3015','-H','localhost'],{cwd:path.join(root,'apps/baztune-web'),stdio:'inherit'})
];
let stopping=false;
function stop(code=0){if(stopping)return;stopping=true;for(const child of children){if(!child.pid||child.exitCode!==null)continue;if(process.platform==='win32')spawn('taskkill',['/pid',String(child.pid),'/T','/F'],{stdio:'ignore'});else child.kill('SIGTERM');}process.exitCode=code;}
for(const child of children){child.on('error',()=>stop(1));child.on('exit',code=>stop(code||0));}
process.on('SIGINT',()=>stop());process.on('SIGTERM',()=>stop());
console.log('Auto: http://localhost:3056 · BTune: http://localhost:3015');
console.log('Connect BTune from Auto, then approve the connection in BTune.');
