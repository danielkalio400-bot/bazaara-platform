import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,copyFileSync,cpSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {localAPI} from '../runtime/start-local-api.mjs';
import {webBuild} from '../build/build-connected-web.mjs';

test('local API addresses are fixed and reject unsupported service names',()=>{
 assert.equal(localAPI('booking-api').host,'127.0.0.1');
 assert.equal(localAPI('booking-api').port,4072);
 assert.equal(localAPI('auto-api').port,4056);
 assert.equal(localAPI('bmap-api').port,4038);
 for(const service of ['__proto__','unknown','../booking-api'])assert.throws(()=>localAPI(service));
});
test('the build helper passes webpack to Next directly, including project paths with spaces',()=>{
 const root=mkdtempSync(path.join(tmpdir(),'bazaara build path '));
 try{mkdirSync(path.join(root,'node_modules/next/dist/bin'),{recursive:true});writeFileSync(path.join(root,'node_modules/next/dist/bin/next'),'');const spec=webBuild('auto-web',root);assert.equal(spec.command,process.execPath);assert.deepEqual(spec.args,[path.join(root,'node_modules/next/dist/bin/next'),'build','--webpack']);assert.equal(spec.cwd,path.join(root,'apps/auto-web'));assert.throws(()=>webBuild('../other',root));}finally{rmSync(root,{recursive:true,force:true});}
});
test('Booking starts on IPv4 port 4072 despite stale settings and retains its existing records and environment',async()=>{
 const root=mkdtempSync(path.join(tmpdir(),'bazaara local startup ')),source=fileURLToPath(new URL('../..',import.meta.url));let child,logs='';
 try{
  for(const folder of ['scripts/runtime','services/booking-api','apps/booking-web/lib','packages/travel-ui/src','user-data'])mkdirSync(path.join(root,folder),{recursive:true});
  copyFileSync(path.join(source,'scripts/runtime/start-local-api.mjs'),path.join(root,'scripts/runtime/start-local-api.mjs'));
  copyFileSync(path.join(source,'scripts/runtime/bazid-local.mjs'),path.join(root,'scripts/runtime/bazid-local.mjs'));
  cpSync(path.join(source,'services/booking-api/src'),path.join(root,'services/booking-api/src'),{recursive:true});
  cpSync(path.join(source,'apps/booking-web/lib'),path.join(root,'apps/booking-web/lib'),{recursive:true});
  copyFileSync(path.join(source,'packages/travel-ui/src/model.mjs'),path.join(root,'packages/travel-ui/src/model.mjs'));
  const data=path.join(root,'user-data'),database=path.join(data,'booking.sqlite'),db=new DatabaseSync(database);
  db.exec("CREATE TABLE retained_record(value TEXT);INSERT INTO retained_record VALUES('keep this record');");db.close();
  const envFile=path.join(root,'services/booking-api/.env'),envText='BOOKING_API_HOST=::1\nBOOKING_API_PORT=48922\nBOOKING_DATA_DIR="'+data.replaceAll('\\','/')+'"\n';writeFileSync(envFile,envText);
  child=spawn(process.execPath,[path.join(root,'scripts/runtime/start-local-api.mjs'),'booking-api'],{cwd:tmpdir(),env:{...process.env,BOOKING_API_HOST:'::1',BOOKING_API_PORT:'48923',BOOKING_DATA_DIR:data},stdio:['ignore','pipe','pipe']});child.stdout.on('data',d=>logs+=d);child.stderr.on('data',d=>logs+=d);
  let response;
  for(let i=0;i<100;i++){if(child.exitCode!==null)throw Error(logs);try{response=await fetch('http://127.0.0.1:4072/health',{signal:AbortSignal.timeout(300)});if(response.ok)break;}catch{}await new Promise(r=>setTimeout(r,50));}
  assert.ok(response?.ok,logs);assert.equal((await response.json()).ok,true);assert.match(logs,/127\.0\.0\.1:4072/);assert.equal(readFileSync(envFile,'utf8'),envText);
  const check=new DatabaseSync(database);assert.equal(check.prepare('SELECT value FROM retained_record').get().value,'keep this record');check.close();
 }finally{
  if(child&&child.exitCode===null){const exited=new Promise(r=>child.once('exit',r));child.kill('SIGTERM');await exited;}
  rmSync(root,{recursive:true,force:true});
 }
});

test('BMap starts without a mandatory env file and reports missing routing data',async()=>{
 const source=fileURLToPath(new URL('../..',import.meta.url)),data=mkdtempSync(path.join(tmpdir(),'bmap local startup '));let child,logs='';
 try{
  child=spawn(process.execPath,[path.join(source,'scripts/runtime/start-local-api.mjs'),'bmap-api'],{cwd:tmpdir(),env:{...process.env,BMAP_DATA_DIR:data,BMAP_API_PORT:'49999',BMAP_VALHALLA_URL:'',BMAP_GEOCODE_BASE_URL:''},stdio:['ignore','pipe','pipe']});child.stdout.on('data',d=>logs+=d);child.stderr.on('data',d=>logs+=d);
  let response;for(let i=0;i<100;i++){if(child.exitCode!==null)throw Error(logs);try{response=await fetch('http://127.0.0.1:4038/v1/capabilities',{signal:AbortSignal.timeout(300)});if(response.ok)break;}catch{}await new Promise(r=>setTimeout(r,50));}
  assert.ok(response?.ok,logs);const caps=await response.json();assert.equal(caps.service,'bmap-api');assert.equal(caps.routing,false);assert.equal(caps.geocoding,false);assert.match(logs,/127\.0\.0\.1:4038/);
 }finally{if(child&&child.exitCode===null){const exited=new Promise(r=>child.once('exit',r));child.kill('SIGTERM');await exited;}rmSync(data,{recursive:true,force:true});}
});
