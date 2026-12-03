import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,cpSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createServer} from 'node:net';
import {DatabaseSync} from 'node:sqlite';
import {bchatAPIOrigin} from '../../packages/media-bridge/bchat-origin.mjs';
import {probeBChat} from '../runtime/bchat-local.mjs';
const root=fileURLToPath(new URL('../..',import.meta.url)),entry=path.join(root,'scripts/runtime/bchat-local.mjs');
const cleanEnv=()=>{const env={...process.env};delete env.BCHAT_API_ORIGIN;delete env.BCHAT_DATA_DIR;delete env.BCHAT_OTP_ADAPTER_URL;delete env.BCHAT_OTP_ADAPTER_TOKEN;return env;};
test('BChat origin normalization fixes HTTP loopback aliases and retains HTTPS hosts',()=>{
 for(const origin of [undefined,'','http://localhost:4060','http://[::1]:4060'])assert.equal(bchatAPIOrigin(origin),'http://127.0.0.1:4060');
 assert.equal(bchatAPIOrigin('https://chat.example.test:8443'),'https://chat.example.test:8443');
 for(const bad of ['broken','http://example.test','https://user:secret@chat.example.test','https://chat.example.test/path','https://chat.example.test?q=1','file:///etc/passwd'])assert.throws(()=>bchatAPIOrigin(bad));
});
test('BChat plan uses production Next environment precedence and expansion without rewriting config',()=>{
 const directory=mkdtempSync(path.join(tmpdir(),'bchat plan '));
 try{
  const web=path.join(directory,'apps/bchat-web');mkdirSync(web,{recursive:true});
  writeFileSync(path.join(web,'.env'),'BCHAT_API_ORIGIN=http://localhost:49990\n');writeFileSync(path.join(web,'.env.local'),'CHAT_PORT=49991\nBCHAT_API_ORIGIN=http://localhost:$CHAT_PORT\n');
  const run=env=>spawnSync(process.execPath,[entry,'plan',directory],{env,encoding:'utf8'});
  const result=run(cleanEnv());assert.equal(result.status,0,result.stderr);assert.equal(JSON.parse(result.stdout).origin,'http://127.0.0.1:49991');
  const inherited=run({...cleanEnv(),BCHAT_API_ORIGIN:'https://configured.example.test'});assert.equal(JSON.parse(inherited.stdout).origin,'https://configured.example.test');
  const conflict=run({...cleanEnv(),BCHAT_API_ORIGIN:'http://localhost:4056'});assert.notEqual(conflict.status,0);assert.match(conflict.stderr,/conflicts with another Bazaara service/);
  assert.equal(readFileSync(path.join(web,'.env.local'),'utf8'),'CHAT_PORT=49991\nBCHAT_API_ORIGIN=http://localhost:$CHAT_PORT\n');
 }finally{rmSync(directory,{recursive:true,force:true});}
});
test('a configured remote BChat API is never replaced with a local database',()=>{
 const directory=mkdtempSync(path.join(tmpdir(),'bchat remote '));
 try{mkdirSync(path.join(directory,'apps/bchat-web'),{recursive:true});const result=spawnSync(process.execPath,[entry,'start-api',directory],{env:{...cleanEnv(),BCHAT_API_ORIGIN:'https://configured.example.test'},encoding:'utf8'});assert.notEqual(result.status,0);assert.match(result.stderr,/no local replacement/);assert.equal(existsSync(path.join(directory,'services/bchat-api/data')),false);}finally{rmSync(directory,{recursive:true,force:true});}
});
test('BChat readiness rejects unrelated pages, unhealthy responses and overlarge bodies',async()=>{
 const good={ok:true,service:'bchat-api',identity:'verified-phone-and-device',storage:'sqlite-ciphertext-envelopes',phoneVerification:false};
 assert.equal((await probeBChat('http://localhost:4060',async()=>Response.json(good))).ready,true);
 const webRequests=[];assert.equal((await probeBChat('http://localhost:3060',async url=>{webRequests.push(url);if(webRequests.length===1)throw Error('IPv6 listener unavailable');return Response.json(good);},true)).ready,true);assert.deepEqual(webRequests,['http://localhost:3060/api/bchat/v1/capabilities','http://127.0.0.1:3060/api/bchat/v1/capabilities']);
 for(const response of [Response.json({...good,service:'other-api'}),Response.json(good,{status:503}),Response.json({ok:true}),new Response('x'.repeat(17000))])assert.equal((await probeBChat('http://localhost:4060',async()=>response)).ready,false);
});
test('actual native BChat startup retains the existing database, auth secret and service environment',{timeout:20000},async()=>{
 const directory=mkdtempSync(path.join(tmpdir(),'bchat native startup '));let child,logs='';
 try{
  const reservation=createServer();await new Promise(resolve=>reservation.listen(0,'127.0.0.1',resolve));const port=reservation.address().port;await new Promise(resolve=>reservation.close(resolve));
  const service=path.join(directory,'services/bchat-api'),web=path.join(directory,'apps/bchat-web'),data=path.join(service,'retained');mkdirSync(web,{recursive:true});mkdirSync(data,{recursive:true});cpSync(path.join(root,'services/bchat-api/src'),path.join(service,'src'),{recursive:true});
  writeFileSync(path.join(web,'.env.local'),'BCHAT_API_ORIGIN=http://localhost:'+port+'\n');const setting='PORT=49992\nBCHAT_DATA_DIR=./retained\n';writeFileSync(path.join(service,'.env'),setting);const secret=Buffer.alloc(32,17);writeFileSync(path.join(data,'auth-secret'),secret);const database=path.join(data,'bchat.sqlite'),seed=new DatabaseSync(database);seed.exec("CREATE TABLE retained_record(value TEXT);INSERT INTO retained_record VALUES('existing record');");seed.close();
  child=spawn(process.execPath,[entry,'start-api',directory],{cwd:tmpdir(),env:{...cleanEnv(),PORT:'49993'},stdio:['ignore','pipe','pipe']});child.stdout.on('data',value=>logs+=value);child.stderr.on('data',value=>logs+=value);
  let result;for(let n=0;n<100;n++){if(child.exitCode!==null)throw Error(logs);try{result=await fetch('http://127.0.0.1:'+port+'/v1/capabilities');if(result.ok)break;}catch{}await new Promise(resolve=>setTimeout(resolve,50));}
  assert.ok(result?.ok,logs);assert.equal((await result.json()).phoneVerification,false);assert.equal((await fetch('http://127.0.0.1:'+port+'/v1/me')).status,401);assert.deepEqual(readFileSync(path.join(data,'auth-secret')),secret);assert.equal(readFileSync(path.join(service,'.env'),'utf8'),setting);const db=new DatabaseSync(database);assert.equal(db.prepare('SELECT value FROM retained_record').get().value,'existing record');db.close();
 }finally{if(child&&child.exitCode===null){const closed=new Promise(resolve=>child.once('exit',resolve));child.kill('SIGTERM');await closed;}rmSync(directory,{recursive:true,force:true});}
});
