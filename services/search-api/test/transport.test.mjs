import test from 'node:test';
import assert from 'node:assert/strict';
import { readJsonResponse } from '../src/transport.mjs';

test('bounded upstream JSON cancels chunked overflow without Content-Length', async()=>{
  let cancelled=false;
  const body=new ReadableStream({start(controller){controller.enqueue(new TextEncoder().encode('{"results":"'));controller.enqueue(new Uint8Array(2048));},cancel(){cancelled=true;}});
  await assert.rejects(readJsonResponse(new Response(body),{maxBytes:100}),{code:'UPSTREAM_INVALID_RESPONSE'});
  assert.equal(cancelled,true);
});
test('declared size, multibyte text and invalid JSON are rejected; valid bounded JSON works',async()=>{
  await assert.rejects(readJsonResponse(new Response('{"x":1}',{headers:{'content-length':'5000'}}),{maxBytes:10}),{code:'UPSTREAM_INVALID_RESPONSE'});
  await assert.rejects(readJsonResponse({text:async()=>'{"x":"'+ 'é'.repeat(30)+'"}'},{maxBytes:50}),{code:'UPSTREAM_INVALID_RESPONSE'});
  await assert.rejects(readJsonResponse(new Response('not JSON')),{code:'UPSTREAM_INVALID_RESPONSE'});
  assert.deepEqual(await readJsonResponse(new Response('{"results":[]}')),{results:[]});
});
