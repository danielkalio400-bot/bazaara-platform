import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../..',import.meta.url));
const powershell=process.env.BAZAARA_TEST_POWERSHELL||(process.platform==='win32'?'powershell.exe':'pwsh');
test('Windows Prisma unlock scopes process termination and refuses a real file lock',{timeout:20000},async()=>{
 const fixture=mkdtempSync(path.join(tmpdir(),'bazaara prisma path '));
 try{
  const result=await new Promise((resolve,reject)=>{
   let stdout='',stderr='';
   const child=spawn(powershell,['-NoProfile','-NonInteractive','-File',path.join(root,'scripts/tests/windows-prisma.integration.test.ps1'),'-HelperPath',path.join(root,'scripts/runtime/windows-prisma.ps1'),'-FixtureRoot',fixture],{stdio:['ignore','pipe','pipe']});
   child.stdout.on('data',data=>stdout+=data);child.stderr.on('data',data=>stderr+=data);child.once('error',reject);child.once('exit',code=>resolve({code,stdout,stderr}));
  });
  assert.equal(result.code,0,result.stdout+'\n'+result.stderr);
  assert.match(result.stdout,/PRISMA_UNLOCK_CHECKS=13/);process.stdout.write(result.stdout);
 }finally{rmSync(fixture,{recursive:true,force:true});}
});
