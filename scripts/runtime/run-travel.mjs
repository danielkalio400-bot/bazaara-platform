import {spawn} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const mode=process.argv[2]==='production'?'production':'development';
const children=['run-auto-btune.mjs','run-booking.mjs'].map(script=>spawn(process.execPath,[path.join(root,'scripts','runtime',script),mode],{cwd:root,stdio:'inherit'}));
let stopping=false;
function stop(code=0){if(stopping)return;stopping=true;process.exitCode=code;for(const child of children){if(!child.pid||child.exitCode!==null)continue;if(process.platform==='win32')spawn('taskkill',['/pid',String(child.pid),'/T','/F'],{stdio:'ignore'});else child.kill('SIGTERM');}}
for(const child of children){child.on('error',()=>stop(1));child.on('exit',code=>stop(code??1));}
process.on('SIGINT',()=>stop());process.on('SIGTERM',()=>stop());
console.log('Auto: http://localhost:3056 · BTune: http://localhost:3015 · Booking: http://localhost:3072');
