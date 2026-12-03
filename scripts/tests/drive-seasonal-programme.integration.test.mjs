import test from 'node:test';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import Fastify from 'fastify';
const target=new URL(process.env.DRIVE_TEST_DATABASE_URL??'http://invalid');if(target.hostname!=='127.0.0.1'||!/^\/drive_test_[a-f0-9]+$/.test(target.pathname))throw Error('Disposable loopback database required');Object.assign(process.env,{DATABASE_URL:target.href,NODE_ENV:'test',REGION:'NG'});
const {db}=await import('../../packages/db/src/index.ts'),{seasonalProgrammeRoutes}=await import('../../services/platform-api/src/drive/seasonal-programme-routes.ts'),{resolveDriveSeason,runSeasonalAutomationPass}=await import('../../services/platform-api/src/drive/seasonal-engine.ts'),{DRIVE_CELEBRATIONS,DRIVE_SEASONAL_ART_VERSION,DRIVE_SEASONAL_RULES_VERSION}=await import('../../packages/contracts/src/index.ts');
test('regional recurrence approval, replays, override, worker transitions and rollback use persistent data',async()=>{
 const app=Fastify();app.addHook('onRequest',async req=>{if(req.headers['x-test-user'])req.auth={userId:req.headers['x-test-user'],sessionId:'fixture',channel:'WEB',scopes:[]};});app.setErrorHandler((e,_r,reply)=>reply.code(e.statusCode??(e.name==='ZodError'?400:500)).send({error:{message:e.message}}));await seasonalProgrammeRoutes(app);
 try{
  const users=await Promise.all(['Author','Reviewer','Denied'].map(displayName=>db.user.create({data:{displayName}}))),[author,reviewer,denied]=users;
  const role=await db.role.create({data:{key:randomUUID(),name:'Seasonal programme test',permissions:{create:['operations.mobility.manage','admin.feature_flags'].map(key=>({permission:{connectOrCreate:{where:{key},create:{key}}}}))}}});for(const u of [author,reviewer])await db.userRole.create({data:{userId:u.id,roleId:role.id,scopeKey:'platform'}});
  const config={startsYear:2026,events:[...DRIVE_CELEBRATIONS],mothersDayRule:'MOTHERING_SUNDAY',artVersion:DRIVE_SEASONAL_ART_VERSION,rulesVersion:DRIVE_SEASONAL_RULES_VERSION},path='/v1/admin/drive/seasonal/programme';
  async function call(user,payload,key=randomUUID()){const r=await app.inject({method:'POST',url:path,headers:{'x-test-user':user.id,'idempotency-key':key},payload});return{status:r.statusCode,body:r.json()};}
  const draft={market:'NG',version:0,action:'PROPOSE',config,reason:'Reviewed regional calendar proposal'};assert.equal((await call(denied,draft)).status,403);
  const key=randomUUID(),results=await Promise.all([call(author,draft,key),call(author,draft,key)]);assert.deepEqual(results.map(r=>r.status),[200,200]);assert.equal(await db.driveSeasonalProgramme.count(),1);
  const midnight=new Date('2026-09-29T23:00Z');assert.equal(await resolveDriveSeason('NG',midnight),null);
  const approve={market:'NG',version:1,action:'APPROVE',reviewed:true,reason:'Independent artwork and calendar review'};assert.equal((await call(author,approve)).status,409);assert.equal((await call(reviewer,{...approve,reviewed:false})).status,400);assert.equal((await call(reviewer,approve)).status,200);
  assert.equal((await resolveDriveSeason('NG',midnight)).event,'drivers-day');assert.equal(await resolveDriveSeason('GH',midnight),null);
  await Promise.all([runSeasonalAutomationPass(midnight),runSeasonalAutomationPass(midnight)]);assert.equal(await db.auditLog.count({where:{action:'drive.seasonal.activated'}}),1);
  await runSeasonalAutomationPass(new Date('2026-10-02T00:00Z'));assert.equal(await db.auditLog.count({where:{action:'drive.seasonal.default_restored'}}),1);
  assert.equal((await call(author,{...draft,version:2})).status,200);assert.equal((await resolveDriveSeason('NG',midnight)).event,'drivers-day','A draft never disables the current approved programme');
  await db.driveSeasonalSchedule.create({data:{id:'override-ng-driver',version:1,market:'NG',localDate:'2026-09-30',event:'drivers-day',priority:10,state:'WITHDRAWN'}});assert.equal(await resolveDriveSeason('NG',midnight),null);
  await db.driveSeasonalSchedule.create({data:{id:'override-ng-driver',version:2,market:'NG',localDate:'2026-09-30',event:'drivers-day',priority:10,state:'APPROVED'}});assert.equal((await resolveDriveSeason('NG',midnight)).id,'override-ng-driver');
  await db.driveSeasonalControl.create({data:{market:'NG',suspended:true,version:1,changedBy:reviewer.id}});assert.equal(await resolveDriveSeason('NG',midnight),null);
  assert.equal((await call(reviewer,{market:'NG',version:3,action:'WITHDRAW',reason:'Stop recurrence while preserving dated schedules'})).status,200);
  assert.equal(await db.driveSeasonalProgramme.count(),4);
 }finally{await app.close();await db.$disconnect();}
});
