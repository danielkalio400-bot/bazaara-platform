import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {parseReport,submitReport} from '../src/reports.mjs';
import {createSearchServer} from '../src/server.mjs';
const reportId='735aa59c-7c36-4cf8-8e89-e11b3375027d';
const receipt={reportId,status:'received',createdAt:'2026-10-07T20:00:00Z',message:'Received for manual review.'};
test('reports validate public source URL, enum and notes without forwarding query/identity',async()=>{
  let request;
  const result=await submitReport({url:'https://example.org/page',reason:'outdated',detail:'Please review.',query:'SECRET_QUERY',userId:'private-user',ip:'private-ip',title:'not-stored'},{fetchImpl:async(url,options)=>{request={url:new URL(url),options};return {ok:true,status:201,json:async()=>receipt};}});
  assert.equal(request.url.pathname,'/v1/reports');assert.deepEqual(JSON.parse(request.options.body),{url:'https://example.org/page',reason:'outdated',notes:'Please review.'});assert.equal(request.options.headers.Cookie,undefined);assert.equal(result.reportId,reportId);assert.equal(result.status,'received');
  for(const raw of [{url:'http://127.0.0.1/secret',reason:'privacy'},{url:'javascript:evil()',reason:'spam'},{url:'https://example.org',reason:'delete'},{url:'https://example.org',reason:'unsafe',detail:'x'.repeat(2001)}])assert.throws(()=>parseReport(raw));
});
test('no report success is fabricated if engine fails or lacks durable receipt ID',async()=>{
  await assert.rejects(submitReport({url:'https://example.org',reason:'spam'},{fetchImpl:async()=>({ok:false,status:503})}),{code:'ENGINE_ERROR'});
  await assert.rejects(submitReport({url:'https://example.org',reason:'spam'},{fetchImpl:async()=>({ok:true,status:201,json:async()=>({status:'received'})})}),{code:'REPORT_INVALID_RESPONSE'});
});
test('public report HTTP uses POST, bounded JSON, normal rate limiting and request IDs',async t=>{
  let accepted=0;const server=createSearchServer({report:async raw=>{parseReport(raw);accepted++;return receipt;},rateLimit:()=>true});server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>server.close());const base=`http://127.0.0.1:${server.address().port}`;
  const good=await fetch(`${base}/v1/reports`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:'https://example.org/page',reason:'broken',detail:'404 on source.'})});assert.equal(good.status,201);assert.ok((await good.json()).requestId);assert.equal(accepted,1);
  assert.equal((await fetch(`${base}/v1/reports`)).status,405);
  const large=await fetch(`${base}/v1/reports`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:'https://example.org',reason:'spam',detail:'x'.repeat(21000)})});assert.equal(large.status,413);assert.ok((await large.json()).requestId);assert.equal(accepted,1);
  const bad=await fetch(`${base}/v1/reports`,{method:'POST',headers:{'Content-Type':'application/json'},body:'not-json'});assert.equal(bad.status,400);assert.equal(accepted,1);
  const type=await fetch(`${base}/v1/reports`,{method:'POST',body:'text'});assert.equal(type.status,415);
});
