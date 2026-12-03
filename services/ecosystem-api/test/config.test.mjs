import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig, fixedEndpoint } from '../src/config.mjs';
import { boundedJson } from '../src/ai.mjs';
test('only operator-fixed HTTPS or loopback targets and explicit scopes may be configured',()=> {
  assert.equal(fixedEndpoint('http://127.0.0.1:4032',{originOnly:true}),'http://127.0.0.1:4032');
  for(const url of ['http://external.example/api','https://key:secret@example.com/api','file:///tmp/secret','https://example.com/api?token=secret']) assert.throws(()=>fixedEndpoint(url));
  assert.throws(()=>loadConfig({ECOSYSTEM_WORKLOAD_KEYS_JSON:'{"nova":{"secret":"weak","scopes":["*"]}}'}));
  assert.throws(()=>loadConfig({ECOSYSTEM_FEATURE_FLAGS_JSON:'{"security":{"enabled":true,"percentage":100}}'}));
});
test('provider response stream is bounded even with a false content-length and is cancelled',async()=> {
  let cancelled=false;
  const response=new Response(new ReadableStream({pull(controller){controller.enqueue(new Uint8Array(10000));},cancel(){cancelled=true;}}),{headers:{'Content-Length':'1'}});
  await assert.rejects(boundedJson(response,2000),/exceeded/); assert.equal(cancelled,true);
  await assert.rejects(boundedJson(new Response('not-json')),/invalid JSON/);
});
