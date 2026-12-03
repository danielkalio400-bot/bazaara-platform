import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createHmac} from 'node:crypto';
import {NextRequest} from 'next/server.js';
const secret='proxy-test-secret-at-least-32-characters';
const products=[['bmail','PRODUCT_API_ORIGIN','PRODUCT_INTERNAL_SECRET',4336],['calendar','CALENDAR_API_ORIGIN','CALENDAR_INTERNAL_SECRET',4328],['contacts','CONTACTS_API_ORIGIN','CONTACTS_INTERNAL_SECRET',4329]];
async function listen(server){await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));return 'http://127.0.0.1:'+server.address().port;}
test('all three verified-owner proxies bound request/response sizes and reject credential redirection',async t=>{
 let mode='normal',identityCalls=0,apiCalls=0;
 const identity=http.createServer((req,res)=>{identityCalls++;if(mode==='redirectIdentity'){res.writeHead(302,{location:'http://127.0.0.1:1/credential-sink'});return res.end();}if(mode==='largeIdentity'){res.writeHead(200,{'content-type':'application/json','content-length':'1000000'});return res.end('{}');}if(req.headers.cookie!=='fixture_session=valid'){res.writeHead(401);return res.end('{}');}res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({user:{id:'verified-alice'}}));});
 const api=http.createServer((req,res)=>{apiCalls++;if(mode==='redirectApi'){res.writeHead(302,{location:'http://127.0.0.1:1/identity-sink'});return res.end();}if(mode==='largeApi'){res.writeHead(200,{'content-length':String(17*1024*1024)});return res.end('{}');}const token=String(req.headers['x-bazaara-identity']),[body,sig]=token.split('.');assert.equal(sig,createHmac('sha256',secret).update(body).digest('base64url'));assert.equal(JSON.parse(Buffer.from(body,'base64url')).sub,'verified-alice');assert.equal(req.headers.cookie,undefined);assert.equal(req.headers['x-bazaara-user'],undefined);res.writeHead(200,{'content-type':'application/json'});res.end('{"items":[]}');});
 const platform=await listen(identity),upstream=await listen(api);t.after(()=>{identity.close();api.close();});process.env.PLATFORM_API_ORIGIN=platform;
 for(const [product,apiName,secretName,port] of products){process.env[apiName]=upstream;process.env[secretName]=secret;process.env[product.toUpperCase()+'_WEB_ORIGIN']='http://localhost:'+port;const {relay}=await import(`../../${product}-web/app/api/_proxy.ts`);const url='http://localhost:'+port+'/api/items',servicePath=product==='bmail'?'/api/v1/items':'/v1/items';const request=(method='GET',cookie='fixture_session=valid',extra={})=>new NextRequest(url,{method,headers:{cookie,origin:'http://localhost:'+port,'x-bazaara-user':'forged-owner','content-type':'application/json'},...extra});
  await t.test(product+' verifies the session before signing the immutable owner',async()=>{mode='normal';const r=await relay(request(),servicePath);assert.equal(r.status,200);assert.deepEqual(await r.json(),{items:[]});assert.equal((await relay(request('GET','fixture_session=forged'),servicePath)).status,401);});
  await t.test(product+' rejects cross-origin mutation and streamed oversize before decode',async()=>{mode='normal';const before=identityCalls;const badOrigin=new NextRequest(url,{method:'POST',headers:{cookie:'fixture_session=valid',origin:'https://attacker.example'},body:'{}'});assert.equal((await relay(badOrigin,servicePath)).status,403);const stream=new ReadableStream({start(controller){controller.enqueue(new Uint8Array(1200000));controller.close();}});assert.equal((await relay(request('POST','fixture_session=valid',{body:stream,duplex:'half'}),servicePath)).status,413);assert.equal(identityCalls,before);});
  await t.test(product+' rejects oversized and redirecting identity/API replies',async()=>{for(const value of ['largeIdentity','redirectIdentity','largeApi','redirectApi']){mode=value;const r=await relay(request(),servicePath);assert.equal(r.status,502,value);}mode='normal';});
 }
 assert.ok(apiCalls>0);
});
