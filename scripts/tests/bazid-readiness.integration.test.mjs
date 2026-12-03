import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'tsx/esm/api';
import { probeBazId } from '../runtime/bazid-local.mjs';

// Use the actual Platform routes/error serialization. Only the database's
// SELECT 1 health boundary is stubbed; no account or existing database is used.
process.env.NODE_ENV='test';
process.env.LOG_LEVEL='silent';
process.env.DATABASE_URL='postgresql://isolated:fixture@127.0.0.1:1/not_a_user_database?connect_timeout=1';
register();
const {db}=await import('../../packages/db/src/index.ts');
const {buildApp}=await import('../../services/platform-api/src/app.ts');

test('actual Platform anonymous 401 makes startup ready while sign-in remains required',async()=>{
 const original=db.$queryRaw;
 let available=true,healthQueries=0;
 db.$queryRaw=async(strings)=>{
  assert.equal(strings.join(''),'SELECT 1');
  healthQueries++;
  if(!available)throw Error('Isolated health boundary is unavailable');
  return [{ready:1}];
 };
 const app=await buildApp();
 try{
  await app.listen({host:'127.0.0.1',port:0});
  const origin='http://127.0.0.1:'+app.server.address().port;
  const anonymous=await fetch(origin+'/v1/bazid/me');
  assert.equal(anonymous.status,401);
  const body=await anonymous.json();
  assert.equal(body.code??body.error?.code,'UNAUTHENTICATED');
  assert.equal(body.user,undefined);
  assert.equal(healthQueries,0,'anonymous identity check must not query user records');
  const ready=await probeBazId(origin);
  assert.equal(ready.ready,true);
  assert.equal(ready.reason,'ready');
  assert.equal(healthQueries,1);
  // A second startup check must reuse the same healthy service.
  assert.equal((await probeBazId(origin)).ready,true);
  available=false;
  const unavailable=await probeBazId(origin);
  assert.equal(unavailable.ready,false);
  assert.equal(unavailable.reason,'database');
  assert.equal(healthQueries,3);
 }finally{
  await app.close();
  db.$queryRaw=original;
  await db.$disconnect();
 }
});
