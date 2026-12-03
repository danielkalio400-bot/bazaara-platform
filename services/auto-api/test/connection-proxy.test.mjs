import test from 'node:test';
import assert from 'node:assert/strict';
const {connectionProxy}=await import('../../../packages/media-bridge/connection-proxy.mjs');
test('app adapter forwards only owned session/link/media calls and never exposes cookies in its response',async()=>{
 const real=globalThis.fetch,calls=[];globalThis.fetch=async(url,options)=>{calls.push({url,options});return Response.json({enabled:true},{headers:{'set-cookie':'must-not-leak=private'}});};
 try{
  const request=new Request('http://localhost:3015/api/auto-connection/link',{method:'PUT',headers:{host:'localhost:3015',origin:'http://localhost:3015',cookie:'private-session','x-auto-account':'alice','content-type':'application/json'},body:JSON.stringify({revision:0,enabled:true})});
  const response=await connectionProxy(request,'btune');assert.equal(response.status,200);assert.equal(response.headers.get('set-cookie'),null);assert.equal(calls[0].url,'http://127.0.0.1:4056/v1/app-links/btune');assert.equal(calls[0].options.headers.cookie,'private-session');assert.equal(calls[0].options.headers['x-auto-account'],'alice');assert.equal(calls[0].options.redirect,'error');
  assert.equal((await connectionProxy(new Request('http://localhost:3060/api/auto-connection/media',{method:'POST'}),'bchat')).status,404);
  assert.equal((await connectionProxy(new Request('http://localhost:3015/api/auto-connection/other'),'btune')).status,404);
  assert.equal((await connectionProxy(new Request('http://localhost:3015/api/auto-connection/link',{method:'PUT',headers:{origin:'https://foreign.invalid'}}),'btune')).status,403);assert.equal(calls.length,1);
 }finally{globalThis.fetch=real;}
});
