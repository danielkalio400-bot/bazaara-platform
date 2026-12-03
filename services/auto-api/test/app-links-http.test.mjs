import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createAutoServer} from '../src/server.mjs';
test('shared app connections require a valid BazID, matching account and trusted write origin',async()=>{
 const root=await mkdtemp(path.join(tmpdir(),'linked-apps-http-'));
 const {server}=createAutoServer({root,env:{},fetcher:async(url,options)=>options.headers.cookie==='expired'?Response.json({},{status:401}):Response.json({user:{id:options.headers.cookie}})});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;
 const call=(path,method='GET',body,owner='alice',expected='alice',source='http://localhost:3056')=>fetch(origin+'/v1/'+path,{method,headers:{...(owner?{cookie:owner}:{}),...(expected?{'x-auto-account':expected}:{}),origin:source,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
 try{
  assert.equal((await call('app-links/btune','GET',undefined,'')).status,401);
  assert.equal((await call('app-links/btune','GET',undefined,'expired','expired')).status,401);
  assert.equal((await call('app-links/btune','GET',undefined,'alice','bob')).status,401);
  assert.equal((await call('app-links/btune','GET',undefined,'alice','')).status,401);
  assert.equal((await call('app-links/btune','PUT',{revision:0,enabled:true},'alice','alice','https://foreign.invalid')).status,403);
  assert.equal((await call('app-links/btune','PUT',{revision:0,enabled:true})).status,200);
  assert.equal((await(await call('app-links/btune','GET',undefined,'bob','bob')).json()).enabled,false);
  assert.equal((await call('media/btune/command','POST',{action:'play'},'bob','bob')).status,403);
  assert.equal((await call('app-links/btune','PUT',{revision:1,enabled:false})).status,200);
  assert.equal((await(await call('app-links/btune')).json()).enabled,false);
  // A media tab reaching its own rate limit must not make the account/session
  // service appear unavailable to the rest of Auto.
  for(let n=0;n<125;n++)await call('media/btune');
  assert.equal((await call('media/btune')).status,429);
  assert.equal((await call('session')).status,200);
 }finally{await new Promise(resolve=>server.close(resolve));await rm(root,{recursive:true,force:true});}
});
