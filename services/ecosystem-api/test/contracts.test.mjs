import { test } from 'node:test';
import assert from 'node:assert/strict';
import { signWorkload, verifyWorkload, validateEvent, boundaryContext } from '../../../packages/ecosystem-contracts/src/index.mjs';
const secret = 'test-only-workload-key-with-over-32-bytes';
const keys = { news:{secret,scopes:['events:publish:public','events:publish:private','events:publish:enterprise']} };
const input = {issuer:'news',subject:'user-1',workspace:null,scopes:['events:publish:public'],method:'POST',path:'/v1/events',body:'{"version":1}',now:1700000000000};
test('workload signatures bind audience, short expiration, exact method, path and body bytes',() => {
  const token = signWorkload(secret,input);
  assert.equal(verifyWorkload(keys,token,input).sub,'user-1');
  for (const override of [{method:'GET'},{path:'/v1/ai/generate'},{body:'{"version":2}'},{now:input.now+61000}]) assert.throws(() => verifyWorkload(keys,token,{...input,...override}),/signature/);
  assert.throws(() => verifyWorkload(keys,`${token}x`,input),/signature/);
  assert.throws(() => verifyWorkload(keys,`${token}=`,input),/signature/);
  assert.throws(() => signWorkload(secret,{...input,expiresIn:61}),/at most 60/);
});
test('a valid signature does not grant scopes beyond the configured issuer and never accepts unverified identity headers',() => {
  const token = signWorkload(secret,{...input,scopes:['ai:private']});
  assert.throws(() => verifyWorkload(keys,token,input),/signature/);
  assert.throws(() => verifyWorkload({},signWorkload(secret,input),input),/signature/);
});
test('event ownership and public/private/enterprise namespace authorization are independent',() => {
  const claims = {iss:'news',sub:'user-1',workspace:null,scopes:['events:publish:public','events:publish:private','events:publish:enterprise']};
  const event = {id:'event-1',type:'STORY_UPDATED',schema_version:1,entity_id:'story-1',boundary:'private',idempotency_key:'event-1',data:{version:1,source_refs:['article-1']}};
  assert.equal(validateEvent(event,claims).namespace,'private:user-1');
  assert.throws(() => validateEvent({...event,type:'PAYMENT_CAPTURED'},claims),/publisher must own/);
  assert.throws(() => validateEvent({...event,schema_version:2},claims),/publisher must own/);
  assert.throws(() => validateEvent({...event,data:{text:'private message'}},claims),/Unsupported/);
  assert.throws(() => boundaryContext(claims,'enterprise','events:publish'),/workspace/);
  assert.throws(() => boundaryContext({...claims,scopes:[]},'public','events:publish'),/required capability/);
});
