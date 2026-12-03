import {spawn} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..'),development=process.argv[2]!=='production';
const next=path.join(root,'node_modules/next/dist/bin/next');if(!fs.existsSync(next))throw Error('Run npm install in the Bazaara project first.');
const children=[spawn(process.execPath,[...(development?['--watch']:[]),path.join(root,'scripts/runtime/start-local-api.mjs'),'auto-api'],{cwd:path.join(root,'services/auto-api'),stdio:'inherit'}),spawn(process.execPath,[next,...(development?['dev','--webpack']:['start']),'-p','3056','-H','localhost'],{cwd:path.join(root,'apps/auto-web'),stdio:'inherit'})];
let closing=false;function stop(code=0){if(closing)return;closing=true;for(const c of children)c.kill('SIGTERM');process.exitCode=code;}
for(const child of children){child.on('error',()=>stop(1));child.on('exit',code=>stop(code||0));}process.on('SIGINT',()=>stop());process.on('SIGTERM',()=>stop());
