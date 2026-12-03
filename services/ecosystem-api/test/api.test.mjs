import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createEcosystemServer } from '../src/server.mjs';
import { loadConfig } from '../src/config.mjs';
import { EcosystemStore } from '../src/store.mjs';
import { signWorkload } from '../../../packages/ecosystem-contracts/src/index.mjs';
const secret = 'test-only-workload-secret-at-least-32bytes';
const scopes = ['events:publish:public','events:publish:private','events:publish:enterprise','events:consume:public','events:consume:private','events:consume:enterprise','events:replay:public','events:replay:private','ai:public','ai:private','ai:enterprise','tool:search:public','audit:read','quota:read'];
function fixtureConfig(override = {}) {
  return loadConfig({ ECOSYSTEM_WORKLOAD_KEYS_JSON:JSON.stringify({news:{secret,scopes},search:{secret,scopes},nova:{secret,scopes}}),
    ECOSYSTEM_SUBSCRIPTIONS_JSON:JSON.stringify([{consumer:'search',event_types:['STORY_UPDATED'],boundaries:['public','private','enterprise']}]),
    ECOSYSTEM_MODEL_ROUTES_JSON:JSON.stringify([{alias:'local-text',model:'test-model',endpoint:'http://127.0.0.1:9999/v1/chat/completions',tasks:['text','reasoning'],boundaries:['public'],input_cost_micros_per_million:1000000,output_cost_micros_per_million:1000000}]),
    ECOSYSTEM_SEARCH_API_ORIGIN:'http://127.0.0.1:4020',...override });
}
async function fixture(run, {config=fixtureConfig(),fetchImpl=async () => new Response(JSON.stringify({ready:true}))} = {}) {
  const store = new EcosystemStore(), server = createEcosystemServer({config,store,fetchImpl}); server.listen(0,'127.0.0.1'); await once(server,'listening'); const origin=`http://127.0.0.1:${server.address().port}`;
  const request = async (path,input,{issuer='search',subject='user-1',workspace=null,requestScopes=scopes,authorization,method=input===undefined?'GET':'POST',rawBody}={}) => {
    const body = rawBody ?? (input === undefined ? '' : JSON.stringify(input));
    const token = authorization ?? `Workload ${signWorkload(secret,{issuer,subject,workspace,scopes:requestScopes,method,path,body})}`;
    const response = await fetch(`${origin}${path}`,{method,headers:{Authorization:token,...(method==='POST'?{'Content-Type':'application/json'}:{})},...(method==='POST'?{body}:{})});
    return {status:response.status,body:await response.json(),token,rawBody:body};
  };
  try { await run({origin,request,store,server}); } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); store.close(); }
}
test('registry, liveness and scoped workload auth are truthful, body-bound and replay-safe',async () => fixture(async ({origin,request}) => {
  const registry = await (await fetch(`${origin}/v1/capabilities`)).json(); assert.equal(registry.release,'ecosystem-v16');
  assert.equal(registry.capabilities.find(value=>value.id==='private.search').status,'not_configured');
  assert.equal(registry.capabilities.find(value=>value.id==='nova.generate').status,'limited');
  assert.equal(registry.capabilities.find(value=>value.id==='search.query').status,'available');
  assert.equal(JSON.stringify(registry).includes(secret),false); assert.equal(JSON.stringify(registry).includes('9999'),false);
  const first=await request('/v1/ai/usage'); assert.equal(first.status,200);
  assert.equal((await request('/v1/ai/usage',undefined,{authorization:first.token})).body.code,'REPLAYED_REQUEST');
  assert.equal((await request('/v1/ai/usage',undefined,{requestScopes:['ai:public']})).status,403);
  const response=await fetch(`${origin}/v1/ai/usage`,{headers:{'x-bazaara-user':'user-1','x-bazaara-internal':secret}}); assert.equal(response.status,401);
}));
test('real HTTP event publication, dedupe, lease acknowledgement and namespace isolation',async () => fixture(async ({request}) => {
  const event={id:'story-event-1',type:'STORY_UPDATED',schema_version:1,entity_id:'story-1',boundary:'private',idempotency_key:'story-event-1',data:{version:1,source_refs:['article-1']}};
  assert.equal((await request('/v1/events',event,{issuer:'news'})).status,201);
  assert.equal((await request('/v1/events',event,{issuer:'news'})).body.duplicate,true);
  assert.equal((await request('/v1/events',{...event,id:'another',type:'PAYMENT_CAPTURED'},{issuer:'news'})).status,403);
  assert.equal((await request('/v1/events/claim',{boundary:'private'},{subject:'user-2'})).body.deliveries.length,0);
  const delivery=(await request('/v1/events/claim',{boundary:'private'})).body.deliveries[0]; assert.equal(delivery.event.entity_id,'story-1');
  const ack={boundary:'private',delivery_id:delivery.delivery_id,lease_token:delivery.lease_token,success:true};
  assert.equal((await request('/v1/events/ack',ack,{subject:'user-2'})).status,404);
  assert.equal((await request('/v1/events/ack',ack)).body.status,'completed');
  assert.equal((await request('/v1/events/ack',ack)).body.duplicate,true);
  assert.equal((await request('/v1/events/claim',{boundary:'enterprise'})).body.code,'WORKSPACE_REQUIRED');
}));
test('grounded shared generation uses fixed route, checked citations, quotas and metadata-only auditing',async () => {
  let modelCalls=0;
  await fixture(async ({request,store}) => {
    const input={task:'text',mode:'grounded',boundary:'public',prompt:'Private prompt must not be retained',source_refs:[{id:'source-1',title:'Evidence',text:'Only authorized source excerpt.',url:'https://example.org/evidence'}],max_output_tokens:32,idempotency_key:'ai-1'};
    const generated=await request('/v1/ai/generate',input); assert.equal(generated.status,200); assert.deepEqual(generated.body.citation_ids,['source-1']);
    assert.equal(generated.body.model.generated,true); assert.equal(generated.body.usage.tokens,30); assert.equal(modelCalls,1);
    assert.equal((await request('/v1/ai/generate',input)).body.code,'INFERENCE_ALREADY_SUBMITTED'); assert.equal(modelCalls,1);
    assert.equal((await request('/v1/ai/usage')).body.usage.charged_tokens,30);
    const persisted=JSON.stringify(store.db.prepare('SELECT * FROM ai_operations').all()) + JSON.stringify(store.db.prepare('SELECT * FROM audit').all());
    assert.equal(persisted.includes(input.prompt),false); assert.equal(persisted.includes(input.source_refs[0].text),false); assert.equal(persisted.includes(secret),false);
    const extra=await request('/v1/ai/generate',{...input,idempotency_key:'ai-2',url:'https://attacker.example/api'}); assert.equal(extra.status,400); assert.equal(modelCalls,1);
    assert.equal((await request('/v1/ai/generate',{...input,idempotency_key:'ai-3',boundary:'private'})).body.code,'MODEL_NOT_CONFIGURED'); assert.equal(modelCalls,1);
  },{fetchImpl:async (target,options) => {
    assert.equal(String(target),'http://127.0.0.1:9999/v1/chat/completions'); modelCalls++;
    const input=JSON.parse(options.body); assert.equal(input.model,'test-model'); assert.equal(input.max_tokens,32); assert.equal(options.redirect,'error');
    return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({answer:'A cited answer.',citation_ids:['source-1']})}}],usage:{prompt_tokens:20,completion_tokens:10}}));
  }});
});
test('invalid citations and provider output remain failed, accounted, and non-replayable',async () => fixture(async ({request}) => {
  const input={task:'text',mode:'grounded',boundary:'public',prompt:'what',source_refs:[{id:'source-1',title:'Evidence',text:'excerpt'}],max_output_tokens:16,idempotency_key:'bad-cite-1'};
  assert.equal((await request('/v1/ai/generate',input)).body.code,'INVALID_MODEL_PROVENANCE');
  assert.equal((await request('/v1/ai/generate',input)).body.code,'INFERENCE_ALREADY_SUBMITTED');
  assert.ok((await request('/v1/ai/usage')).body.usage.charged_tokens>0);
},{fetchImpl:async () => new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({answer:'Unsourced',citation_ids:['invented-source']})}}]}))}));
test('model timeout settles the reservation, protects quota, and never leaks provider details',async () => fixture(async ({request}) => {
  const input={task:'text',mode:'answer',boundary:'public',prompt:'hi',max_output_tokens:16,idempotency_key:'timeout-1'};
  const result=await request('/v1/ai/generate',input); assert.equal(result.status,504); assert.equal(result.body.code,'MODEL_TIMEOUT'); assert.equal(JSON.stringify(result.body).includes('9999'),false);
  const usage=(await request('/v1/ai/usage')).body.usage; assert.equal(usage.reserved_tokens,0); assert.ok(usage.charged_tokens>0);
},{config:fixtureConfig({ECOSYSTEM_PROVIDER_TIMEOUT_MS:'100'}),fetchImpl:async (_target,options)=>new Promise((_resolve,reject)=>options.signal.addEventListener('abort',()=>reject(new Error('secret endpoint token')),{once:true}))}));
test('public Search tool restricts all targets, never permits private fallback, and disables query logging',async () => {
  let calls=0;
  await fixture(async ({request}) => {
    const input={tool_name:'search.query',boundary:'public',arguments:{q:'anything',category:'web'}};
    const result=await request('/v1/tools/execute',input); assert.equal(result.status,200); assert.deepEqual(result.body.side_effects,[]); assert.equal(calls,1);
    assert.equal((await request('/v1/tools/execute',{...input,boundary:'private'})).status,403);
    assert.equal((await request('/v1/tools/execute',{...input,arguments:{q:'anything',url:'https://attacker.example'}})).status,400);
    assert.equal((await request('/v1/tools/execute',input,{requestScopes:['ai:public']})).status,403); assert.equal(calls,1);
  },{fetchImpl:async target=>{calls++;const url=new URL(target);assert.equal(url.origin,'http://127.0.0.1:4020');assert.equal(url.pathname,'/v1/search');assert.equal(url.searchParams.get('incognito'),'1');return new Response(JSON.stringify({results:[],source:'owned'}));}});
});
test('feature kill switches do not waive authorization and block configured execution',async () => fixture(async ({request})=> {
  const result=await request('/v1/ai/generate',{task:'text',mode:'answer',boundary:'public',prompt:'hi',max_output_tokens:16,idempotency_key:'disabled'}); assert.equal(result.body.code,'FEATURE_DISABLED');
},{config:fixtureConfig({ECOSYSTEM_FEATURE_FLAGS_JSON:'{"nova.generate":{"enabled":false,"percentage":0}}'}),fetchImpl:async()=>{throw new Error('must not invoke');}}));
test('unconfigured model routes and private connectors are reported without fabricated answers',async () => fixture(async ({origin,request})=> {
  const registry=await (await fetch(`${origin}/v1/capabilities`)).json(); assert.equal(registry.capabilities.find(value=>value.id==='nova.generate').status,'not_configured');
  const answer=await request('/v1/ai/generate',{task:'text',mode:'answer',boundary:'public',prompt:'hi',max_output_tokens:16,idempotency_key:'absent'}); assert.equal(answer.status,503); assert.equal(answer.body.code,'MODEL_NOT_CONFIGURED');
},{config:fixtureConfig({ECOSYSTEM_MODEL_ROUTES_JSON:'[]'}),fetchImpl:async()=>{throw new Error('no target');}}));
