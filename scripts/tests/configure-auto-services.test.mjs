import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {parseEnv} from 'node:util';
test('Auto reuses service settings and the Weather public origin without replacing operator values',()=>{
 const root=mkdtempSync(path.join(tmpdir(),'auto settings '));
 const put=(rel,text)=>{const p=path.join(root,rel);mkdirSync(path.dirname(p),{recursive:true});writeFileSync(p,text);};
 try{
  put('apps/auto-web/.env.local','BMAP_API_ORIGIN=http://localhost:4038\nWEATHER_APP_ORIGIN=http://127.0.0.1:3079\nBOOKING_API_ORIGIN=http://localhost:4072\n');
  put('apps/weather-web/.env.local','WEATHER_APP_ORIGIN=https://weather.example\n');
  put('services/auto-api/.env','BOOKING_API_ORIGIN=https://operator-booking.example\nAUTO_TRAFFIC_TOKEN=retained\n');
  const run=()=>{const r=spawnSync(process.execPath,[fileURLToPath(new URL('../configuration/configure-auto-services.mjs',import.meta.url)),root],{cwd:tmpdir(),encoding:'utf8'});assert.equal(r.status,0,r.stderr);assert.ok(!r.stdout.includes('retained'));};
  run();const first=readFileSync(path.join(root,'services/auto-api/.env'),'utf8'),env=parseEnv(first);
  assert.equal(env.BOOKING_API_ORIGIN,'https://operator-booking.example');assert.equal(env.AUTO_TRAFFIC_TOKEN,'retained');assert.equal(env.BMAP_API_ORIGIN,'http://localhost:4038');assert.equal(env.WEATHER_APP_ORIGIN,'http://127.0.0.1:3079');assert.equal(env.WEATHER_REQUEST_ORIGIN,'https://weather.example');
  run();assert.equal(readFileSync(path.join(root,'services/auto-api/.env'),'utf8'),first);
 }finally{rmSync(root,{recursive:true,force:true});}
});
