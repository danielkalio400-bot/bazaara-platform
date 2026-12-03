import test from 'node:test';
import assert from 'node:assert/strict';
import {areas,concernedAppIds} from '../src/areas.ts';
import {forwardConsole,targetPath} from '../src/proxy.ts';
import {registry} from '../../../apps/operations-web/lib/app-registry.ts';
import {caseAppWhere,supportedOperationApps} from '../../../services/platform-api/src/support/app-scope.ts';
import {sumMinor} from '../../../services/platform-api/src/operations/report-math.ts';
const request=(path='overview',options={})=>new Request('http://localhost:3044/api/console/'+path,options);
const authenticated=(path='overview',options={})=>request(path,{...options,headers:{cookie:'bazid_session=test',...options.headers}});
const json=data=>Response.json(data);

test('19 unique areas map exactly 58 unique concerned apps from the unchanged 90-app catalogue',()=>{
 assert.equal(areas.length,19);assert.equal(new Set(areas.map(a=>a.id)).size,19);assert.equal(areas.flatMap(a=>a.apps).length,58);assert.equal(concernedAppIds.size,58);
 for(const id of concernedAppIds)assert.ok(registry.some(a=>a.id===id),id);
 assert.deepEqual([...supportedOperationApps].sort(),[...concernedAppIds].sort());
 assert.deepEqual(areas.find(a=>a.id==='commerce').apps,['shopping','grocery','food','pharmacy']);
 assert.equal(concernedAppIds.has('admin'),false);assert.equal(concernedAppIds.has('analytics'),false);
});
test('fixed gateway allow-list rejects arbitrary upstream paths and unsupported mutations',()=>{
 for(const [parts,method] of [[['http://evil.test'],'GET'],[['cases','..'],'GET'],[['roles','a/b'],'POST'],[['flags'],'POST'],[['users'],'DELETE'],[['platform','private'],'GET']])assert.equal(targetPath(parts,method),null);
 assert.equal(targetPath(['roles','user-1','platform.operations.agent'],'DELETE'),'/v1/operations/access/user-1/roles/platform.operations.agent');
 assert.equal(targetPath(['cases','case-1','messages'],'POST'),'/v1/admin/support/cases/case-1/messages');
});
test('missing session is denied before any fetch; client identity headers grant no access',async()=>{
 let calls=0;const result=await forwardConsole(request('overview',{headers:{'x-bazaara-user':'owner'}}),['overview'],async()=>{calls++;return json({});});
 assert.equal(result.status,401);assert.equal(calls,0);assert.equal(result.headers.get('cache-control'),'no-store');
});
test('cross-origin mutations fail before fetching, including a supplied session cookie',async()=>{
 let calls=0;for(const origin of [undefined,'https://untrusted.example']){const headers=origin?{origin}:{};const r=await forwardConsole(authenticated('flags/test',{method:'PATCH',headers,body:'{}'}),['flags','test'],async()=>{calls++;return json({});});assert.equal(r.status,403);}assert.equal(calls,0);
});
test('session and feature-policy reads require management permission first',async()=>{
 for(const name of ['session','flags']){const paths=[];const r=await forwardConsole(authenticated(name),[name],async(url)=>{paths.push(new URL(url).pathname);return new Response('{}',{status:403});});assert.equal(r.status,403);assert.deepEqual(paths,['/v1/operations/management/overview']);}
});
test('gateway preserves session, strips spoofed identity and private identity fields, disables cache and redirects',async()=>{
 const paths=[];const r=await forwardConsole(authenticated('session',{headers:{'x-bazaara-user':'owner'}}),['session'],async(url,options)=>{paths.push(new URL(url).pathname);assert.equal(options.headers.cookie,'bazid_session=test');assert.equal(options.headers['x-bazaara-user'],undefined);assert.equal(options.redirect,'error');assert.equal(options.cache,'no-store');return json(paths.length===1?{}:{user:{id:'u1',displayName:'Employee',emails:['private'],phones:['private'],roles:['owner']}});});
 assert.equal(r.status,200);assert.deepEqual(await r.json(),{user:{id:'u1',displayName:'Employee'},employeeVerified:true});
});
test('only approved query keys are forwarded',async()=>{
 const r=await forwardConsole(authenticated('cases?appId=food&q=test&admin=true&target=https://evil.test'),['cases'],async(url)=>{assert.equal(new URL(url).search,'?q=test&appId=food');return json({cases:[],scope:{appId:'food',version:1}});});assert.equal(r.status,200);
});
test('service errors clear data and do not expose internal response details',async()=>{
 for(const status of [401,403,409,500]){const r=await forwardConsole(authenticated(),['overview'],async()=>new Response('private stacktrace',{status}));assert.equal(r.status,status);assert.ok(!(await r.text()).includes('stacktrace'));}
 const malformed=await forwardConsole(authenticated(),['overview'],async()=>new Response('not json'));assert.equal(malformed.status,502);
 const offline=await forwardConsole(authenticated(),['overview'],async()=>{throw new Error('private socket config');});assert.equal(offline.status,503);
});
test('flag changes require reason and preserve the concurrency token',async()=>{
 const options={method:'PATCH',headers:{origin:'http://localhost:3044'},body:JSON.stringify({enabled:true})};let calls=0;
 let r=await forwardConsole(authenticated('flags/f1',options),['flags','f1'],async()=>{calls++;return json({});});assert.equal(r.status,400);assert.equal(calls,0);
 const body={enabled:true,reason:'Approved launch',expectedUpdatedAt:'2026-10-29T00:00:00.000Z'};r=await forwardConsole(authenticated('flags/f1',{...options,body:JSON.stringify(body)}),['flags','f1'],async(url,init)=>{assert.deepEqual(JSON.parse(init.body),body);return json({flag:{key:'f1'}});});assert.equal(r.status,200);
});
test('console internal notes cannot accidentally send a customer reply',async()=>{
 for(const internal of [false,undefined]){let calls=0;const r=await forwardConsole(authenticated('cases/c1/messages',{method:'POST',headers:{origin:'http://localhost:3044'},body:JSON.stringify({body:'note',internal})}),['cases','c1','messages'],async()=>{calls++;return json({});});assert.equal(r.status,400);assert.equal(calls,0);}
});
test('oversized JSON mutations are rejected',async()=>{const r=await forwardConsole(authenticated('roles/u1',{method:'POST',headers:{origin:'http://localhost:3044'},body:JSON.stringify({roleKey:'a'.repeat(66000)})}),['roles','u1'],async()=>{throw new Error('Must not fetch');});assert.equal(r.status,413);});
test('app case filters combine app metadata with only compatible legacy identifiers',()=>{
 assert.deepEqual(caseAppWhere('shopping'),{OR:[{context:{path:['appId'],equals:'shopping'}},{order:{vertical:'SHOPPING'}}]});
 assert.deepEqual(caseAppWhere('grocery').OR[1],{order:{vertical:'GROCERY'}});
 assert.deepEqual(caseAppWhere('logistics').OR[1],{category:{in:['LOGISTICS','GO']}});
 assert.deepEqual(caseAppWhere('bmail'),{OR:[{context:{path:['appId'],equals:'bmail'}}]});assert.throws(()=>caseAppWhere('admin'));
});
test('monetary aggregates use integer arithmetic and reject transport overflow',()=>{
 assert.equal(sumMinor([3n,-2n,null],n=>n),1);assert.equal(sumMinor([],n=>n),0);assert.throws(()=>sumMinor([BigInt(Number.MAX_SAFE_INTEGER),1n],n=>n),/transport range/);assert.equal(sumMinor([BigInt(Number.MAX_SAFE_INTEGER),-1n],n=>n),Number.MAX_SAFE_INTEGER-1);
});

test('an older API cannot publish unscoped cases as an app-filtered queue',async()=>{for(const data of [{cases:[{id:'other-app'}]},{cases:[],scope:{appId:'drive',version:1}}]){const r=await forwardConsole(authenticated('cases?appId=food'),['cases'],async()=>json(data));assert.equal(r.status,503);assert.match((await r.json()).error.message,/Restart the Platform API/);}});
