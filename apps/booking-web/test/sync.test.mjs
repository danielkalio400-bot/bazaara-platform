import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyData,mergeSnapshots,resolveConflict,validCache,importDeviceData} from '../lib/sync.mjs';
const note=(id,title=id)=>({id,title,destination:'Lagos',date:'2030-01-02',end:'',detail:'',reference:'',url:'',createdAt:'2026-10-01T00:00:00Z'});
const clone=structuredClone;
test('Independent edits from two devices merge without losing favorite removals',()=>{
  const base=emptyData();base.notes=[note('a')];base.favorites=['s1','s2'];
  const local=clone(base),remote=clone(base);local.notes.push(note('l'));remote.notes.push(note('r'));local.favorites=['s2','s3'];remote.favorites.push('s4');
  const result=mergeSnapshots(base,local,remote);assert.deepEqual(result.conflicts,[]);assert.deepEqual(new Set(result.data.notes.map(n=>n.id)),new Set(['a','l','r']));assert.deepEqual(result.data.favorites,['s2','s3','s4']);
});
test('Remote deletion of an unchanged record is kept',()=>{const base=emptyData();base.notes=[note('a')];const remote=emptyData();assert.deepEqual(mergeSnapshots(base,clone(base),remote).data.notes,[]);});
test('Concurrent edits and edit/delete require explicit review',()=>{
  const base=emptyData();base.notes=[note('a')];const local=clone(base),remote=clone(base);local.notes[0].title='Device title';remote.notes=[];
  const result=mergeSnapshots(base,local,remote);assert.equal(result.conflicts.length,1);assert.equal(result.data.notes[0].title,'Device title');
  assert.equal(resolveConflict(result.data,result.conflicts[0],'local').notes[0].title,'Device title');assert.deepEqual(resolveConflict(result.data,result.conflicts[0],'remote').notes,[]);
});
test('Profile fields merge separately and preserve the reminder opt-out',()=>{
  const base=emptyData(),local=clone(base),remote=clone(base);local.preferences.notifications=false;remote.preferences.name='Traveler';
  const result=mergeSnapshots(base,local,remote);assert.deepEqual(result.conflicts,[]);assert.equal(result.data.preferences.notifications,false);assert.equal(result.data.preferences.name,'Traveler');
  local.preferences.name='Device name';const conflict=mergeSnapshots(base,local,remote).conflicts[0];assert.equal(conflict.id,'name');
});
test('A reviewed device merge never overwrites account records or profile',()=>{
  const device=emptyData(),account=emptyData();device.preferences.name='Local';account.preferences.name='Account';device.notes=[note('a','Local')];account.notes=[note('a','Account')];
  const merged=importDeviceData(account,device);assert.equal(merged.notes[0].title,'Account');assert.equal(merged.preferences.name,'Account');
});
test('Malformed and unsafe cached reviews are rejected',()=>{
  const data=emptyData();assert.throws(()=>validCache({revision:-1,data,base:data}));
  assert.throws(()=>validCache({revision:1,data,base:data,conflicts:[{key:'preferences:__proto__',kind:'preferences',id:'__proto__',local:{polluted:true},remote:null}]}));
  assert.equal({}.polluted,undefined);
});
