import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {AutoStore} from '../src/store.mjs';
import {createAppLinks} from '../src/app-links.mjs';
import {createEcosystem} from '../src/ecosystem.mjs';
const state={id:'original',title:'Road music',artist:'Local test',playing:false,elapsed:0,duration:180,volume:.5,shuffle:false,repeat:'off'};
const instance='12345678-1234-1234-1234-123456789abc';
test('approved and disconnected apps survive server restart and remain isolated by BazID',()=>{
 const folder=mkdtempSync(path.join(tmpdir(),'auto-links-')),file=path.join(folder,'auto.sqlite');let store=new AutoStore(file),links=createAppLinks(store);
 try{
  assert.equal(links.link('alice','btune').enabled,false);
  links.update('alice','btune',{revision:0,enabled:true});links.update('alice','bchat',{revision:0,enabled:true});
  assert.equal(links.link('bob','btune').enabled,false);store.close();store=new AutoStore(file);links=createAppLinks(store);
  assert.equal(links.link('alice','btune').enabled,true);assert.equal(links.link('alice','bchat').enabled,true);
  links.update('alice','btune',{revision:1,enabled:false});store.close();store=new AutoStore(file);links=createAppLinks(store);
  assert.equal(links.link('alice','btune').enabled,false);assert.equal(links.link('alice','btune').revision,2);assert.equal(links.link('alice','bchat').enabled,true);
 }finally{store.close();rmSync(folder,{recursive:true,force:true});}
});
test('stale approvals cannot silently reconnect a manually disconnected app',()=>{
 const store=new AutoStore(':memory:'),links=createAppLinks(store);try{
  links.update('alice','btune',{revision:0,enabled:true});links.update('alice','btune',{revision:1,enabled:false});
  assert.throws(()=>links.update('alice','btune',{revision:1,enabled:true}),e=>e.status===409);
  assert.throws(()=>links.update('alice','unknown',{revision:0,enabled:true}),e=>e.status===404);
  assert.throws(()=>links.update('alice','btune',{revision:2,enabled:'yes'}),e=>e.status===400);
 }finally{store.close();}
});
test('playback sessions expire independently of durable account approval',()=>{
 const store=new AutoStore(':memory:');let time=1000;const links=createAppLinks(store,()=>time);try{
  links.update('alice','btune',{revision:0,enabled:true});links.exchange('alice',{instance,state});
  assert.equal(links.status('alice').active,true);time+=16000;
  assert.equal(links.status('alice').active,false);assert.equal(links.status('alice').link.enabled,true);
  links.exchange('alice',{instance:'22345678-1234-1234-1234-123456789abc',state});assert.equal(links.status('alice').active,true);
  assert.equal(links.status('bob').state,null);
 }finally{store.close();}
});
test('revoking an app drops pending media controls and blocks stale producers immediately',()=>{
 const store=new AutoStore(':memory:'),links=createAppLinks(store);try{
  links.update('alice','btune',{revision:0,enabled:true});links.exchange('alice',{instance,state});links.command('alice',{action:'play'});
  links.update('alice','btune',{revision:1,enabled:false});assert.equal(links.status('alice').state,null);
  assert.throws(()=>links.exchange('alice',{instance,state}),e=>e.status===403);assert.throws(()=>links.command('alice',{action:'play'}),e=>e.status===403);
  links.update('alice','btune',{revision:2,enabled:true});assert.deepEqual(links.exchange('alice',{instance,state}).commands,[]);
 }finally{store.close();}
});
test('media relay validates metadata, rejects competing players and bounds/coalesces controls',()=>{
 const store=new AutoStore(':memory:'),links=createAppLinks(store);try{
  links.update('alice','btune',{revision:0,enabled:true});assert.throws(()=>links.exchange('alice',{instance,state:{...state,duration:999999}}));
  links.exchange('alice',{instance,state});assert.throws(()=>links.exchange('alice',{instance:'22345678-1234-1234-1234-123456789abc',state}),e=>e.status===409);
  for(let n=0;n<100;n++)links.command('alice',{action:'volume',value:n/100});
  const commands=links.exchange('alice',{instance,state}).commands;assert.equal(commands.length,1);assert.equal(commands[0].value,.99);
  assert.throws(()=>links.command('alice',{action:'volume',value:9}));for(let n=0;n<30;n++)links.command('alice',{action:'play'});assert.throws(()=>links.command('alice',{action:'play'}),e=>e.status===429);
 }finally{store.close();}
});
test('closing a player releases only its live session and retains the saved approval',()=>{
 const store=new AutoStore(':memory:'),links=createAppLinks(store);try{
  links.update('alice','btune',{revision:0,enabled:true});links.exchange('alice',{instance,state});
  links.exchange('alice',{instance:'22345678-1234-1234-1234-123456789abc',release:true});assert.equal(links.status('alice').active,true);
  links.exchange('alice',{instance,release:true});assert.equal(links.status('alice').active,false);assert.equal(links.status('alice').link.enabled,true);
  links.exchange('alice',{instance:'22345678-1234-1234-1234-123456789abc',state});assert.equal(links.status('alice').active,true);
 }finally{store.close();}
});
test('initializing remembered apps retains existing ecosystem approvals and vault records',()=>{
 const folder=mkdtempSync(path.join(tmpdir(),'existing-auto-links-')),file=path.join(folder,'auto.sqlite');let store=new AutoStore(file);
 try{
  const ecosystem=createEcosystem({store,env:{},fetcher:fetch});ecosystem.update('alice',{revision:0,scopes:['trips.read','weather.route']});store.save('alice',0,[]);
  createAppLinks(store).update('alice','btune',{revision:0,enabled:true});store.close();store=new AutoStore(file);
  assert.deepEqual(createEcosystem({store,env:{},fetcher:fetch}).permissions('alice').scopes,['trips.read','weather.route']);assert.equal(store.snapshot('alice').revision,1);assert.equal(createAppLinks(store).link('alice','btune').enabled,true);
 }finally{store.close();rmSync(folder,{recursive:true,force:true});}
});
