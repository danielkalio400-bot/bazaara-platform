import test from 'node:test';
import assert from 'node:assert/strict';
import config from '../../../apps/bchat-web/next.config.mjs';
test('only the dedicated device bridge permits the exact configured Auto frame ancestor',async()=>{
 const rules=await config.headers(),bridge=rules.find(rule=>rule.source==='/auto-connect');
 const policy=bridge.headers.find(header=>header.key==='Content-Security-Policy').value;
 assert.ok(policy.includes('frame-ancestors '+(process.env.AUTO_APP_ORIGIN||'http://localhost:3056').replace(/\/$/,'')));
 assert.ok(!policy.includes('frame-ancestors *'));
 assert.ok(rules.find(rule=>rule.source==='/').headers.some(header=>header.key==='X-Frame-Options'&&header.value==='DENY'));
 const defaultPolicy=rules.find(rule=>rule.source==='/:path*').headers.find(header=>header.key==='Content-Security-Policy').value;
 assert.match(defaultPolicy,/frame-ancestors 'none'/);assert.match(defaultPolicy,/object-src 'none'/);
});
