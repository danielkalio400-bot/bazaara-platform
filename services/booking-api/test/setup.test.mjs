import { mkdirSync as mkdirRelocationFixture } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,copyFileSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import {createECDH} from 'node:crypto';
test('Push setup preserves existing settings, generates a matching key pair and refuses silent rotation',()=>{
  const root=mkdtempSync(path.join(os.tmpdir(),'booking-push-'));
  try{
    mkdirSync(path.join(root,'scripts'));mkdirSync(path.join(root,'services/booking-api'),{recursive:true});
    const script=path.join(root,'scripts/installation/setup-booking-push.mjs');mkdirRelocationFixture(path.dirname(script),{recursive:true});copyFileSync(new URL('../../../scripts/installation/setup-booking-push.mjs',import.meta.url),script);
    const file=path.join(root,'services/booking-api/.env'),original='BOOKING_API_PORT=4072\nOTHER_SETTING=keep-this\n';writeFileSync(file,original);
    const result=spawnSync(process.execPath,[script,'mailto:operator@example.com'],{encoding:'utf8'});assert.equal(result.status,0,result.stderr);
    const saved=readFileSync(file,'utf8');assert.ok(saved.startsWith(original));const pub=/^BOOKING_VAPID_PUBLIC_KEY=(.+)$/m.exec(saved)[1],priv=/^BOOKING_VAPID_PRIVATE_KEY=(.+)$/m.exec(saved)[1];assert.equal(Buffer.from(priv,'base64url').length,32);
    const key=createECDH('prime256v1');key.setPrivateKey(Buffer.from(priv,'base64url'));assert.equal(key.getPublicKey().toString('base64url'),pub);assert.doesNotMatch(result.stdout,new RegExp(priv));
    assert.notEqual(spawnSync(process.execPath,[script,'mailto:operator@example.com'],{encoding:'utf8'}).status,0);assert.equal(readFileSync(file,'utf8'),saved);
  }finally{rmSync(root,{recursive:true,force:true});}
});
