import test from 'node:test';import assert from 'node:assert/strict';import {forwardSpecialist} from '../../apps/operations-web/lib/specialist-gateway.ts';
const base='http://localhost:3002/api/operations/v1/admin/drive/seasonal';
const parts=path=>path.slice(1).split('/');
test('annual programme gateway preserves only allowed scope filters and requires employee cookies',async()=>{
 let called=false;const fetcher=async(url,options)=>{called=true;assert.equal(url.search,'?market=GH&year=2027');assert.equal(options.headers.get('cookie'),'fixture=employee');assert.equal(options.headers.get('authorization'),null);return Response.json({programme:null});};
 const path='/v1/admin/drive/seasonal/programme';assert.equal((await forwardSpecialist(new Request(base+'/programme?market=GH&year=2027&secret=discard',{headers:{cookie:'fixture=employee',authorization:'discard'}}),parts(path),fetcher)).status,200);assert.equal(called,true);
 called=false;assert.equal((await forwardSpecialist(new Request(base+'/programme'),parts(path),fetcher)).status,401);assert.equal(called,false);
});
test('privileged writes retain origin/CSRF checks and idempotency headers',async()=>{
 const path='/v1/admin/drive/seasonal/control',headers={cookie:'fixture=employee',origin:'http://localhost:3002','content-type':'application/json','idempotency-key':crypto.randomUUID()},body=JSON.stringify({market:'NG',suspended:true,version:1,reason:'Reviewed emergency rollback'});
 assert.equal((await forwardSpecialist(new Request(base+'/control',{method:'POST',headers:{...headers,origin:'https://invalid.test'},body}),parts(path),()=>{throw Error('must not forward');})).status,403);
 assert.equal((await forwardSpecialist(new Request(base+'/control',{method:'POST',headers,body}),parts(path),async(_url,options)=>{assert.equal(options.body,body);assert.equal(options.headers.get('idempotency-key'),headers['idempotency-key']);return Response.json({control:{version:2}});})).status,200);
});
test('audio upload/preview bounds support real recordings without widening normal action limits',async()=>{
 const audio='/v1/admin/drive/seasonal-audio',payload=JSON.stringify({data:'A'.repeat(90000)}),headers={cookie:'fixture=employee',origin:'http://localhost:3002','content-type':'application/json'};
 assert.equal((await forwardSpecialist(new Request('http://localhost:3002/api/operations'+audio,{method:'POST',headers,body:payload}),parts(audio),async()=>Response.json({state:'DRAFT'}))).status,200);
 assert.equal((await forwardSpecialist(new Request(base+'/programme',{method:'POST',headers,body:payload}),parts('/v1/admin/drive/seasonal/programme'),async()=>{throw Error('must not forward');})).status,413);
 assert.equal((await forwardSpecialist(new Request('http://localhost:3002/api/operations'+audio+'/fixture/preview',{headers}),parts(audio+'/fixture/preview'),async()=>Response.json({data:'A'.repeat(2200000)}))).status,200);
});
test('campaign gateway preserves regional scope, previews and engagement without widening unrelated routes',async()=>{
 for(const suffix of ['','/fixture/preview','/fixture/engagement']){
  const path='/v1/admin/drive/campaigns'+suffix;
  const result=await forwardSpecialist(new Request('http://localhost:3002/api/operations'+path+'?market=GH&secret=discard',{headers:{cookie:'fixture=employee'}}),parts(path),async(url)=>{assert.equal(url.pathname,path);assert.equal(url.searchParams.has('secret'),false);if(!suffix)assert.equal(url.searchParams.get('market'),'GH');return Response.json({previewOnly:true});});
  assert.equal(result.status,200);
 }
 assert.equal((await forwardSpecialist(new Request('http://localhost:3002/api/operations/v1/admin/drive/campaigns/fixture/secrets',{headers:{cookie:'fixture=employee'}}),parts('/v1/admin/drive/campaigns/fixture/secrets'),()=>{throw Error('must not forward');})).status,404);
});

test('campaign market, preview and engagement travel through the staff gateway',async()=>{
 const path='/v1/admin/drive/campaigns',headers={cookie:'fixture=employee'};
 assert.equal((await forwardSpecialist(new Request('http://localhost:3002/api/operations'+path+'?market=GH&secret=discard',{headers}),parts(path),async url=>{assert.equal(url.search,'?market=GH');return Response.json({campaigns:[]});})).status,200);
 for(const suffix of ['/fixture/preview','/fixture/engagement'])assert.equal((await forwardSpecialist(new Request('http://localhost:3002/api/operations'+path+suffix,{headers}),parts(path+suffix),async()=>Response.json({}))).status,200);
 assert.equal((await forwardSpecialist(new Request('http://localhost:3002/api/operations'+path+'/fixture/private-export',{headers}),parts(path+'/fixture/private-export'),async()=>{throw Error('must not forward');})).status,404);
});
test('costume specialist and Drivers Day routes retain strict allowlists and cursor/year filters',async()=>{
 const headers={cookie:'fixture=employee'};
 for(const path of ['/v1/admin/drive/costumes/purchases','/v1/admin/drive/costumes/fitments','/v1/admin/drive/costumes/transfers','/v1/admin/drive/costumes/returns','/v1/admin/drive/costumes/quarantine','/v1/admin/drive/costumes/recalls','/v1/admin/drive/costumes/reconciliation','/v1/admin/drive/costumes/forecast','/v1/admin/drive/costumes/reuse','/v1/admin/drive/drivers-day'])assert.equal((await forwardSpecialist(new Request('http://localhost:3002/api/operations'+path,{headers}),parts(path),async()=>Response.json({}))).status,200);
 for(const [path,query]of [['/v1/admin/drive/costumes/reconciliation','cursor=fixture&limit=10'],['/v1/admin/drive/drivers-day','market=GH&year=2027']])assert.equal((await forwardSpecialist(new Request('http://localhost:3002/api/operations'+path+'?'+query+'&secret=discard',{headers}),parts(path),async url=>{assert.equal(url.search,'?'+query);return Response.json({});})).status,200);
});

test('pool gateway preserves staff cookies, exact routes and write origin without exposing arbitrary actions',async()=>{
 const origin='http://localhost:3002',headers={cookie:'fixture=employee',origin,'content-type':'application/json','idempotency-key':crypto.randomUUID()},pool='/v1/admin/drive/pool';
 for(const suffix of ['','/fixture','/matches/fixture','/appeals/fixture'])assert.equal((await forwardSpecialist(new Request(origin+'/api/operations'+pool+suffix,{headers}),parts(pool+suffix),async()=>Response.json({}))).status,200);
 for(const suffix of ['','/fixture/decision','/entries/fixture/review','/matches/fixture/review','/appeals/fixture/resolve','/fixture/results','/fixture/finalize','/fixture/payout','/fixture/unclaimed']){let calls=0;const fetcher=async(_url,opts)=>{calls++;assert.equal(opts.headers.get('idempotency-key'),headers['idempotency-key']);return Response.json({});};assert.equal((await forwardSpecialist(new Request(origin+'/api/operations'+pool+suffix,{method:'POST',headers:{...headers,origin:'https://invalid.test'},body:'{}'}),parts(pool+suffix),fetcher)).status,403);assert.equal(calls,0);assert.equal((await forwardSpecialist(new Request(origin+'/api/operations'+pool+suffix,{method:'POST',headers,body:'{}'}),parts(pool+suffix),fetcher)).status,200);}
 assert.equal((await forwardSpecialist(new Request(origin+'/api/operations'+pool+'/fixture/force-win',{headers}),parts(pool+'/fixture/force-win'),async()=>{throw Error('Never forward');})).status,404);
});
