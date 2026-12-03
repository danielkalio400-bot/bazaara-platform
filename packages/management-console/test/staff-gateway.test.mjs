import test from 'node:test';
import assert from 'node:assert/strict';
import {forwardConsole} from '../src/proxy.ts';
import {consoleRequest,ConsoleRequestError} from '../src/client.ts';
const request=(path,options={})=>new Request('http://localhost:3002/api/console/'+path,{...options,headers:{cookie:'bazid_session=fixture',...options.headers}});

test('staff reads and role writes forward the existing employee cookie and exact allowed routes',async()=>{
 for(const [parts,method,path] of [[['access'],'GET','/v1/operations/access'],[['users'],'GET','/v1/operations/management/users'],[['roles','u1'],'POST','/v1/operations/access/u1/roles'],[['roles','u1','platform.operations.support'],'DELETE','/v1/operations/access/u1/roles/platform.operations.support']]){
  const mutation=method!=='GET';const result=await forwardConsole(request(parts.join('/')+'?q=Anna&limit=50&admin=true',{method,headers:{...(mutation?{origin:'http://localhost:3002'}:{}),'x-bazaara-user':'spoofed'},...(method==='POST'?{body:JSON.stringify({roleKey:'platform.operations.support'})}:{})}),parts,async(url,options)=>{
   assert.equal(new URL(url).pathname,path);assert.equal(new URL(url).searchParams.get('admin'),null);assert.equal(options.headers.cookie,'bazid_session=fixture');assert.equal(options.headers['x-bazaara-user'],undefined);assert.equal(options.method,method);assert.equal(options.redirect,'error');assert.equal(options.cache,'no-store');if(method==='POST')assert.deepEqual(JSON.parse(options.body),{roleKey:'platform.operations.support'});return Response.json({ok:true});
  });assert.equal(result.status,200);
 }
});
test('staff gateway retains 401/403 denial; no role mutation is made for a rejected origin',async()=>{
 for(const status of [401,403]){const response=await forwardConsole(request('access'),['access'],async()=>Response.json({error:{message:'Private details'}},{status}));assert.equal(response.status,status);assert.doesNotMatch(await response.text(),/Private details/);}
 let calls=0;const response=await forwardConsole(request('roles/u1',{method:'POST',headers:{origin:'https://attacker.invalid'},body:'{}'}),['roles','u1'],async()=>{calls++;return Response.json({})});assert.equal(response.status,403);assert.equal(calls,0);
});
test('role business-rule conflicts remain actionable, while raw errors and server internals stay private',async()=>{
 const body={error:{message:'You cannot remove your own Super Admin role from this screen'}};
 const conflict=await forwardConsole(request('roles/u1/platform.operations.admin',{method:'DELETE',headers:{origin:'http://localhost:3002'}}),['roles','u1','platform.operations.admin'],async()=>Response.json(body,{status:409}));assert.equal((await conflict.json()).error.message,body.error.message);
 for(const status of [409,500]){const result=await forwardConsole(request('roles/u1',{method:'POST',headers:{origin:'http://localhost:3002'},body:'{}'}),['roles','u1'],async()=>new Response('private database stack',{status}));assert.equal(result.status,status);assert.doesNotMatch(await result.text(),/database stack/);}
});
test('server-side API configuration supports the existing public base and explicit private override',async()=>{
 const original={primary:process.env.PLATFORM_API_ORIGIN,legacy:process.env.NEXT_PUBLIC_API_BASE_URL};
 try{delete process.env.PLATFORM_API_ORIGIN;process.env.NEXT_PUBLIC_API_BASE_URL='http://127.0.0.1:4400';let host;
  await forwardConsole(request('access'),['access'],async url=>{host=new URL(url).origin;return Response.json({})});assert.equal(host,'http://127.0.0.1:4400');
  process.env.PLATFORM_API_ORIGIN='http://127.0.0.1:4500';await forwardConsole(request('access'),['access'],async url=>{host=new URL(url).origin;return Response.json({})});assert.equal(host,'http://127.0.0.1:4500');
  process.env.PLATFORM_API_ORIGIN='http://user:password@127.0.0.1:4500/private';let calls=0;const invalid=await forwardConsole(request('access'),['access'],async()=>{calls++;return Response.json({})});assert.equal(invalid.status,503);assert.equal(calls,0);
 }finally{for(const [key,value] of [['PLATFORM_API_ORIGIN',original.primary],['NEXT_PUBLIC_API_BASE_URL',original.legacy]])if(value===undefined)delete process.env[key];else process.env[key]=value;}
});
test('offline upstream returns a retryable API error rather than an empty employee list',async()=>{
 const response=await forwardConsole(request('access'),['access'],async()=>{throw new Error('private socket configuration')});assert.equal(response.status,503);const body=await response.json();assert.equal(body.error.code,'API_UNAVAILABLE');assert.match(body.error.message,/Start the API server/);assert.equal(body.employees,undefined);
});
test('Next loopback normalization retains an exact origin check against the actual local Host',async()=>{
 for(const [host,origin,status] of [['127.0.0.1:3002','http://127.0.0.1:3002',200],['localhost:3002','http://127.0.0.1:3002',403],['127.0.0.1:3002','http://localhost:3002',403],['[::1]:3002','http://[::1]:3002',200],['127.0.0.1:3002','https://attacker.invalid',403]]){
  let calls=0;const result=await forwardConsole(request('roles/u1',{method:'POST',headers:{host,origin,'x-forwarded-host':'attacker.invalid'},body:'{}'}),['roles','u1'],async()=>{calls++;return Response.json({})});assert.equal(result.status,status);assert.equal(calls,status===200?1:0);
 }
});
test('browser transport stays same-origin and provides typed authentication and malformed-response errors',async()=>{
 const original=globalThis.fetch;
 try{globalThis.fetch=async(url,options)=>{assert.equal(url,'/api/console/access');assert.equal(options.credentials,'same-origin');return Response.json({error:{message:'Employee sign-in is required.'}},{status:401})};await assert.rejects(consoleRequest('access'),e=>e instanceof ConsoleRequestError&&e.status===401);
  globalThis.fetch=async()=>new Response('<html>unavailable</html>');await assert.rejects(consoleRequest('access'),e=>e.status===502&&e.code==='INVALID_RESPONSE');
  globalThis.fetch=async()=>{throw new TypeError('Failed to fetch')};await assert.rejects(consoleRequest('access'),e=>e.status===0&&e.code==='CONSOLE_UNAVAILABLE');
 }finally{globalThis.fetch=original;}
});
