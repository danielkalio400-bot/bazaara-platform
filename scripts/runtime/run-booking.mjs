import {spawn} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),development=process.argv[2]!=='production';
const next=path.join(root,'node_modules/next/dist/bin/next');
if(!fs.existsSync(next))throw Error('Run npm install in the Bazaara project first.');
const api=spawn(process.execPath,[...(development?['--watch']:[]),path.join(root,'scripts/runtime/start-local-api.mjs'),'booking-api'],{cwd:path.join(root,'services/booking-api'),stdio:'inherit'});
const web=spawn(process.execPath,[next,...(development?['dev','--webpack']:['start']),'-p','3072','-H','localhost'],{cwd:path.join(root,'apps/booking-web'),stdio:'inherit'});
const children=[api,web];let stopping=false;
function stop(code=0){if(stopping)return;stopping=true;process.exitCode=code;for(const child of children)if(child.exitCode===null)child.kill('SIGTERM');}
for(const child of children){child.on('error',()=>stop(1));child.on('exit',code=>stop(code??1));}
process.on('SIGINT',()=>stop());process.on('SIGTERM',()=>stop());
