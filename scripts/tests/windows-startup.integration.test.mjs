import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {createServer as createTCPServer} from 'node:net';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {existsSync} from 'node:fs';

const root=fileURLToPath(new URL('../..',import.meta.url));
const powershell=process.env.BAZAARA_TEST_POWERSHELL||(process.platform==='win32'?'powershell.exe':'pwsh');
test('PowerShell web readiness accepts actual BazID sign-in HTML and safely reuses its process',{timeout:45000},async()=>{
 assert.ok(existsSync(path.join(root,'apps/bazid-web/.next/BUILD_ID')),'Build bazid-web before this integration test');
 const reservation=createTCPServer();
 await new Promise((resolve,reject)=>{reservation.once('error',reject);reservation.listen(0,'localhost',resolve);});
 const port=reservation.address().port;
 await new Promise(resolve=>reservation.close(resolve));
 let logs='',child;
 const fixture=createServer((request,response)=>{
  if(request.url==='/redirect'){response.writeHead(307,{location:'http://localhost:'+port+'/bazid/sign-in'});return response.end();}
  if(request.url==='/slow'){const timer=setTimeout(()=>response.end('<title>BazID | Bazaara</title>'),5000);request.on('close',()=>clearTimeout(timer));return;}
  response.writeHead(request.url==='/error'?500:200,{'content-type':'text/html'});
  response.end(request.url==='/error'?'<title>BazID | Bazaara</title>':'<title>Unrelated application</title>');
 });
 await new Promise((resolve,reject)=>{fixture.once('error',reject);fixture.listen(0,'localhost',resolve);});
 try{
  child=spawn(process.execPath,[path.join(root,'node_modules/next/dist/bin/next'),'start','-p',String(port),'-H','localhost'],{cwd:path.join(root,'apps/bazid-web'),env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'},stdio:['ignore','pipe','pipe']});
  child.stdout.on('data',data=>logs+=data);child.stderr.on('data',data=>logs+=data);
  for(let i=0;;i++){
   if(child.exitCode!==null)throw Error(logs);
   try{if((await fetch('http://localhost:'+port+'/bazid/sign-in',{signal:AbortSignal.timeout(1000)})).ok)break;}catch{}
   if(i>=100)throw Error('BazID production test app did not start: '+logs);
   await new Promise(resolve=>setTimeout(resolve,100));
  }
  const result=await new Promise((resolve,reject)=>{
   let stdout='',stderr='';
   const check=spawn(powershell,['-NoProfile','-NonInteractive','-File',path.join(root,'scripts/tests/windows-startup.integration.test.ps1'),'-HelperPath',path.join(root,'scripts/runtime/windows-startup.ps1'),'-ProjectRoot',root,'-NodePath',process.execPath,'-AppProcessId',String(child.pid),'-AppPort',String(port),'-FixturePort',String(fixture.address().port)],{stdio:['ignore','pipe','pipe']});
   check.stdout.on('data',data=>stdout+=data);check.stderr.on('data',data=>stderr+=data);check.once('error',reject);check.once('exit',code=>resolve({code,stdout,stderr}));
  });
  assert.equal(result.code,0,result.stdout+'\n'+result.stderr);
  assert.match(result.stdout,/STARTUP_CHECKS=17/);
  process.stdout.write(result.stdout);
 }finally{
  if(child&&child.exitCode===null){const closed=new Promise(resolve=>child.once('exit',resolve));child.kill('SIGTERM');await closed;}
  fixture.closeAllConnections();await new Promise(resolve=>fixture.close(resolve));
 }
});
