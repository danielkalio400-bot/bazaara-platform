import test from 'node:test';
import assert from 'node:assert/strict';
import {specialistPath,forwardSpecialist} from '../../../apps/operations-web/lib/specialist-gateway.ts';
const request=(path,options={})=>new Request('http://localhost:3002/api/operations'+path,{...options,headers:{cookie:'fixture-session=one',...options.headers}});
test('specialist paths are method-scoped and reject traversal and unrelated services',()=>{
 assert.equal(specialistPath(['v1','admin','drive','rides'],'GET'),'/v1/admin/drive/rides');
 for(const parts of [['v1','admin','users'],['v1','admin','drive','..','rides'],['v1','admin','drive','%2f']])assert.equal(specialistPath(parts,'GET'),null);
 assert.equal(specialistPath(['v1','admin','drive','rides'],'DELETE'),null);
 assert.equal(specialistPath(['v1','admin','shopping','orders','search'],'GET'),'/v1/admin/shopping/orders/search');
});
test('specialist requests retain query and cookie but drop spoofed staff identity',async()=>{
 const parts=['v1','admin','drive','rides'];const result=await forwardSpecialist(request('/'+parts.join('/')+'?status=ACTIVE&rideId=ride-1&admin=true',{headers:{'x-bazaara-user':'spoof'}}),parts,async(url,options)=>{assert.equal(new URL(url).searchParams.get('rideId'),'ride-1');assert.equal(new URL(url).searchParams.get('admin'),null);assert.equal(options.headers.get('cookie'),'fixture-session=one');assert.equal(options.headers.get('x-bazaara-user'),null);assert.equal(options.redirect,'error');return Response.json({rides:[]});});assert.equal(result.status,200);
});
test('mutations reject cross-origin requests before contacting upstream',async()=>{
 let calls=0;const result=await forwardSpecialist(request('/v1/admin/food/rules',{method:'PATCH',headers:{origin:'https://evil.test'},body:'{}'}),['v1','admin','food','rules'],async()=>{calls++;return Response.json({});});assert.equal(result.status,403);assert.equal(calls,0);
});
test('missing employee session, permissions, offline and invalid responses are distinct',async()=>{
 const parts=['v1','operations','pay'];assert.equal((await forwardSpecialist(new Request('http://localhost:3002/api/operations/v1/operations/pay'),parts)).status,401);
 for(const status of [401,403])assert.equal((await forwardSpecialist(request('/v1/operations/pay'),parts,async()=>Response.json({secret:'not exposed'},{status}))).status,status);
 assert.equal((await forwardSpecialist(request('/v1/operations/pay'),parts,async()=>{throw Error('internal secret');})).status,503);
 assert.equal((await forwardSpecialist(request('/v1/operations/pay'),parts,async()=>new Response('html'))).status,502);
});
test('writes forward idempotency keys, bounded JSON and exact method',async()=>{
 const parts=['v1','operations','logistics','job-1','requeue'];const result=await forwardSpecialist(request('/'+parts.join('/'),{method:'POST',headers:{origin:'http://localhost:3002','idempotency-key':'fixture-key'},body:'{}'}),parts,async(url,options)=>{assert.equal(options.method,'POST');assert.equal(options.headers.get('idempotency-key'),'fixture-key');return new Response(null,{status:204});});assert.equal(result.status,204);
});

test('existing generic-client business, refund and payout actions remain reachable',()=>{for(const [method,route] of [['PATCH','/v1/operations/businesses/org-1/verification'],['PATCH','/v1/operations/businesses/org-1/verticals/FOOD/status'],['POST','/v1/admin/drive/drivers/user-1/payout-to-wallet'],['POST','/v1/admin/payments/intents/pi-1/refunds']])assert.equal(specialistPath(route.slice(1).split('/'),method),route);});
