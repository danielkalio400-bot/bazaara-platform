import test from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { bridgeMap } from '../app/api/map/_bridge';

process.env.PRODUCT_API_ORIGIN = 'http://127.0.0.1:4038';
process.env.BAZID_API_ORIGIN = 'http://127.0.0.1:4000';
process.env.PRODUCT_INTERNAL_SECRET = 'test-internal-secret';
const origin = 'http://localhost:3038';

test('browser subject cookies and headers cannot impersonate a map account', async t => {
  const original = globalThis.fetch; let calls = 0; globalThis.fetch = async () => { calls++; return Response.json({}); }; t.after(() => { globalThis.fetch = original; });
  const response = await bridgeMap(new NextRequest(origin + '/api/map/saved', { headers: { cookie: 'bazid_sub=victim', 'x-bazaara-user': 'victim', 'x-bazaara-internal': 'test-internal-secret' } }), '/saved');
  assert.equal(response.status, 401); assert.equal(calls, 0);
});

test('private map transport uses the verified BazID subject and sends no browser credentials to BMap', async t => {
  const original = globalThis.fetch; const calls: {url:string;headers:Headers}[] = [];
  globalThis.fetch = async (input, options) => { const url = String(input), headers = new Headers(options?.headers); calls.push({url,headers}); return url.endsWith('/v1/bazid/me') ? Response.json({user:{id:'actual-account'}}) : Response.json({saved:[]}); }; t.after(() => {globalThis.fetch=original;});
  const response = await bridgeMap(new NextRequest(origin+'/api/map/saved',{headers:{cookie:'bazid_session=real-token; bazid_sub=victim','x-bazaara-user':'victim'}}), '/saved');
  assert.equal(response.status,200); assert.equal(calls.length,2); assert.equal(calls[0].headers.get('cookie'),'bazid_session=real-token'); assert.equal(calls[1].headers.get('x-bazaara-user'),'actual-account'); assert.equal(calls[1].headers.get('cookie'),null); assert.equal(calls[1].headers.get('authorization'),null);
});

test('public queries carry no identity and private verification failure never reaches the map service',async t=>{
 const original=globalThis.fetch;let calls:{url:string;headers:Headers}[]=[];globalThis.fetch=async(input,options)=>{calls.push({url:String(input),headers:new Headers(options?.headers)});return String(input).endsWith('/v1/bazid/me')?Response.json({error:'invalid'},{status:401}):Response.json({places:[]});};t.after(()=>{globalThis.fetch=original;});
 let response=await bridgeMap(new NextRequest(origin+'/api/map/search',{headers:{cookie:'bazid_session=real-token'}}),'/search',new URLSearchParams({q:'library'}));assert.equal(response.status,200);assert.equal(calls[0].headers.get('cookie'),null);assert.equal(calls[0].headers.get('x-bazaara-internal'),null);
 calls=[];response=await bridgeMap(new NextRequest(origin+'/api/map/saved',{headers:{cookie:'bazid_session=expired-token'}}),'/saved');assert.equal(response.status,401);assert.equal(calls.length,1);
});

test('admin paths, repeated parameters, cross-site mutation and oversized provider responses are rejected',async t=>{
 const original=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;return new Response(new Uint8Array(2_000_001));};t.after(()=>{globalThis.fetch=original;});
 let response=await bridgeMap(new NextRequest(origin+'/api/map/admin/places/import'),'/admin/places/import');assert.equal(response.status,404);
 response=await bridgeMap(new NextRequest(origin+'/api/map/search'),'/search',new URLSearchParams('q=one&q=two'));assert.equal(response.status,400);
 response=await bridgeMap(new NextRequest(origin+'/api/map/routes',{method:'POST',headers:{origin:'https://other.example'},body:'{}'}),'/routes');assert.equal(response.status,403);assert.equal(calls,0);
 response=await bridgeMap(new NextRequest(origin+'/api/map/search'),'/search',new URLSearchParams({q:'library'}));assert.equal(response.status,503);assert.equal(calls,1);
});

test('mutations accept the actual browser Host when Next canonicalizes the request URL and ignore forwarded origin claims',async t=>{
 const original=globalThis.fetch,calls:{url:string;headers:Headers}[]=[];
 globalThis.fetch=async(input,options)=>{const url=String(input);calls.push({url,headers:new Headers(options?.headers)});return url.endsWith('/v1/bazid/me')?Response.json({user:{id:'actual-account'}}):Response.json({collection:{id:'col_fixture'}},{status:201});};t.after(()=>{globalThis.fetch=original;});
 const response=await bridgeMap(new NextRequest('http://localhost:3038/api/map/collections',{method:'POST',headers:{host:'127.0.0.1:3038',origin:'http://127.0.0.1:3038',cookie:'bazid_session=real-token','content-type':'application/json'},body:JSON.stringify({title:'Actual host'})}),'/collections');
 assert.equal(response.status,201);assert.equal(calls.length,2);assert.equal(calls[1].headers.get('x-bazaara-user'),'actual-account');
 calls.length=0;
 const spoof=await bridgeMap(new NextRequest('http://localhost:3038/api/map/collections',{method:'POST',headers:{host:'localhost:3038',origin:'https://attacker.example','x-forwarded-host':'attacker.example','x-forwarded-proto':'https',cookie:'bazid_session=real-token'},body:'{}'}),'/collections');
 assert.equal(spoof.status,403);assert.equal(calls.length,0);
});
