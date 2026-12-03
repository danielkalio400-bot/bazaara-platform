import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {sealSavedPlace,openSavedPlace} from './saved-place-storage.js';
const value={name:'Home',label:'Private complete address',latitude:4.81,longitude:7.02};
test('saved place encryption hides names, addresses and coordinates with randomized authenticated ciphertext',()=>{
 const key=randomBytes(32),a=sealSavedPlace('place-a','owner-a',value,key),b=sealSavedPlace('place-a','owner-a',value,key);
 assert.notEqual(a.encryptedData,b.encryptedData);assert.equal(a.name,b.name);assert.equal(a.label,'');assert.equal(a.latitude,0);assert.equal(a.longitude,0);assert.equal(JSON.stringify(a).includes(value.label),false);assert.equal(a.name.includes('Home'),false);
 assert.deepEqual(openSavedPlace({...a,id:'place-a',userId:'owner-a'},key),value);
});
test('ciphertext cannot move to another owner/row or unlock with the wrong key',()=>{
 const key=randomBytes(32),sealed=sealSavedPlace('place-a','owner-a',value,key),row={...sealed,id:'place-a',userId:'owner-a'};
 for(const [changed,testKey]of [[{...row,userId:'owner-b'},key],[{...row,id:'place-b'},key],[row,randomBytes(32)]] as const)assert.throws(()=>openSavedPlace(changed,testKey),{statusCode:503});
 assert.notEqual(sealSavedPlace('place-b','owner-b',value,key).name,sealed.name);
});
test('tampered, truncated and unknown saved-place envelopes fail closed',()=>{
 const key=randomBytes(32),row={...sealSavedPlace('a','u',value,key),id:'a',userId:'u'};
 const packed=Buffer.from(row.encryptedData.slice(5),'base64');packed[14]=packed[14]!^1;
 for(const encryptedData of ['BSP1:'+packed.toString('base64'),'BSP1:a','BSP9:unknown'])assert.throws(()=>openSavedPlace({...row,encryptedData},key),{statusCode:503});
});

test('legacy labels preserve their exact stored text during encryption',()=>{const key=randomBytes(32),legacy={...value,name:' Home ',label:'  Existing stored address  '};const row={...sealSavedPlace('legacy','owner',legacy,key),id:'legacy',userId:'owner'};assert.deepEqual(openSavedPlace(row,key),legacy);});
