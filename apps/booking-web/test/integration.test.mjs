import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {connectedURL} from '../lib/booking.mjs';
const script=fileURLToPath(new URL('../../../scripts/installation/install-booking.mjs',import.meta.url));
const seed={
  'package.json':JSON.stringify({name:'bazaara-platform',workspaces:['apps/*'],scripts:{'dev:booking':'npm run dev:workspace','dev:auto':'keep auto command','dev:hotels':'keep hotels command'}}),
  'apps/workspace-web/lib/products.ts':"export const products=[{id:'booking',name:'Booking',category:'Internet',description:'Notes',href:'/internet/booking',status:'preview'},{id:'hotels',name:'Hotels',href:'http://localhost:3075/'}];\n",
  'packages/smart-ui/src/registry.ts':"export const APPS:any[]=[];for(const [slug,name] of [['booking','Booking'],['hotels','Hotels']]){APPS.push({slug,name,port:3021,path:'/internet/'+slug});}\n",
  'packages/internet-ui/src/routes.ts':"export const routes={booking:'http://localhost:3021/internet/booking',hotels:'http://localhost:3075/'};\n",
  'packages/internet-ui/src/expanded/core.mjs':"export const HOME_PORTS={auto:3056,workspace:3021};\n",
  'infrastructure/ecosystems/port-map.json':JSON.stringify({'3056':{name:'Auto',workspace:'apps/auto-web'}})
  ,'apps/workspace-web/app/internet/[tool]/page.tsx':"const tools = ['browser', 'booking', 'hotels'] as const;\n"
};
function fixture(fn){const root=fs.mkdtempSync(path.join(os.tmpdir(),'booking-integration-'));try{for(const [n,v] of Object.entries(seed)){fs.mkdirSync(path.dirname(path.join(root,n)),{recursive:true});fs.writeFileSync(path.join(root,n),v);}return fn(root);}finally{fs.rmSync(root,{recursive:true,force:true});}}
const run=(root,...args)=>spawnSync(process.execPath,[script,root,...args],{encoding:'utf8'});
test('Installer preflight makes no changes',()=>fixture(root=>{
  assert.equal(run(root,'--check').status,0);for(const [n,v] of Object.entries(seed))assert.equal(fs.readFileSync(path.join(root,n),'utf8'),v);
}));
test('Integration changes Booking while preserving Auto and Hotels commands and URLs',()=>fixture(root=>{
  const result=run(root);assert.equal(result.status,0,result.stderr);
  const pkg=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
  assert.match(pkg.scripts['dev:booking'],/run-booking\.mjs/);assert.equal(pkg.scripts['dev:auto'],'keep auto command');assert.equal(pkg.scripts['dev:hotels'],'keep hotels command');
  assert.ok(pkg.workspaces.includes('services/*'));assert.match(pkg.scripts['test:booking'],/booking-api/);
  assert.match(fs.readFileSync(path.join(root,'apps/workspace-web/lib/products.ts'),'utf8'),/http:\/\/localhost:3075\//);
  assert.equal(fs.readFileSync(path.join(root,'apps/workspace-web/app/internet/[tool]/page.tsx'),'utf8'),"const tools = ['browser', 'hotels'] as const;\n");
}));
test('Reapplying integration is idempotent and creates one launcher entry',()=>fixture(root=>{
  assert.equal(run(root).status,0);const first=fs.readFileSync(path.join(root,'packages/smart-ui/src/registry.ts'),'utf8');assert.equal(run(root).status,0);
  assert.equal(fs.readFileSync(path.join(root,'packages/smart-ui/src/registry.ts'),'utf8'),first);assert.equal((first.match(/slug:'booking'/g)||[]).length,1);
}));
test('A port conflict fails before any root project file is changed',()=>fixture(root=>{
  fs.writeFileSync(path.join(root,'infrastructure/ecosystems/port-map.json'),JSON.stringify({'3072':{workspace:'apps/another-app'}}));
  assert.notEqual(run(root).status,0);assert.equal(fs.readFileSync(path.join(root,'package.json'),'utf8'),seed['package.json']);
}));
test('An API port conflict fails before any root project file is changed',()=>fixture(root=>{
  fs.writeFileSync(path.join(root,'infrastructure/ecosystems/port-map.json'),JSON.stringify({'4072':{workspace:'services/another-api'}}));
  assert.notEqual(run(root).status,0);assert.equal(fs.readFileSync(path.join(root,'package.json'),'utf8'),seed['package.json']);
}));
test('Missing integration structure fails before mutation',()=>fixture(root=>{
  fs.writeFileSync(path.join(root,'packages/smart-ui/src/registry.ts'),'custom registry');fs.unlinkSync(path.join(root,'packages/internet-ui/src/routes.ts'));
  assert.notEqual(run(root).status,0);assert.equal(fs.readFileSync(path.join(root,'package.json'),'utf8'),seed['package.json']);
}));
test('A newer Booking release is not downgraded',()=>fixture(root=>{
  fs.mkdirSync(path.join(root,'apps/booking-web'),{recursive:true});fs.writeFileSync(path.join(root,'apps/booking-web/package.json'),JSON.stringify({name:'@bazaara/booking-web',version:'1.0.0'}));
  assert.notEqual(run(root).status,0);assert.equal(fs.readFileSync(path.join(root,'package.json'),'utf8'),seed['package.json']);
}));
test('A newer Booking API release is not downgraded',()=>fixture(root=>{
  fs.mkdirSync(path.join(root,'services/booking-api'),{recursive:true});fs.writeFileSync(path.join(root,'services/booking-api/package.json'),JSON.stringify({name:'@bazaara/booking-api',version:'0.3.0'}));
  assert.notEqual(run(root).status,0);assert.equal(fs.readFileSync(path.join(root,'package.json'),'utf8'),seed['package.json']);
}));
test('Workspace URLs use the local or LAN host and explicit hosted configuration',()=>{
  assert.equal(connectedURL('workspace',{hostname:'localhost',protocol:'http:'}),'http://localhost:3021/');
  assert.equal(connectedURL('workspace',{hostname:'192.168.1.5',protocol:'http:'}),'http://192.168.1.5:3021/');
  assert.equal(connectedURL('workspace',{hostname:'booking.example.com',protocol:'https:'}),'');
  assert.equal(connectedURL('workspace',{hostname:'booking.example.com',protocol:'https:'},{workspace:'https://workspace.example.com/'}),'https://workspace.example.com/');
});
