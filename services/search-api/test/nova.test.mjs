import test from 'node:test';
import assert from 'node:assert/strict';
import { generateSharedOverview } from '../src/nova.mjs';
import { verifyWorkload } from '../../../packages/ecosystem-contracts/src/index.mjs';
const secret='test-only-workload-secret-32-bytes-minimum';
const sources=[{id:1,url:'https://publisher.example/camera',title:'Camera',passage:'A public source passage.'}];
const options={enabled:true,origin:'http://127.0.0.1:4032',secret};

test('shared Nova receives fixed public workload and bounded grounded source references',async()=>{
  const generated=await generateSharedOverview('camera',sources,{...options,fetchImpl:async(target,init)=>{
    assert.equal(new URL(target).pathname,'/v1/ai/generate');const body=JSON.parse(init.body);
    const claims=verifyWorkload({search:{secret,scopes:['ai:public']}},init.headers.Authorization.slice('Workload '.length),{method:'POST',path:'/v1/ai/generate',body:init.body});
    assert.equal(claims.sub,'service:search-public');assert.equal(claims.workspace,null);assert.equal(body.boundary,'public');assert.equal(body.source_refs[0].id,'source-1');assert.equal(init.headers.Cookie,undefined);
    return new Response(JSON.stringify({answer:'A grounded summary.',citation_ids:['source-1'],source_refs:body.source_refs,model:{model:'operator-model'},operation_id:'operation-1'}));
  }});
  assert.equal(generated.sections[0].citations[0],1);assert.equal(generated.generationRoute,'shared-ecosystem-gateway');assert.equal(JSON.stringify(generated).includes(secret),false);
});
test('shared Nova does not call without opt-in and rejects missing config/citation or altered provenance',async()=>{
  let calls=0;assert.equal(await generateSharedOverview('camera',sources,{...options,enabled:false,fetchImpl:async()=>{calls++;}}),null);assert.equal(calls,0);
  await assert.rejects(generateSharedOverview('camera',sources,{...options,secret:''}),{code:'NOVA_CONFIGURATION'});
  for(const raw of [{answer:'Unsupported',citation_ids:[]},{answer:'Unsupported',citation_ids:['source-99']},{answer:'Altered',citation_ids:['source-1'],source_refs:[{id:'source-1',url:'https://attacker.example'}]}])await assert.rejects(generateSharedOverview('camera',sources,{...options,fetchImpl:async()=>new Response(JSON.stringify(raw))}),{code:'NOVA_UNGROUNDED_RESPONSE'});
});
