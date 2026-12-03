import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { RELEASE, EcosystemError, authorize, boundaryContext, exactKeys, identifier, requireThat, validateEvent, verifyWorkload } from '../../../packages/ecosystem-contracts/src/index.mjs';
import { loadConfig } from './config.mjs';
import { EcosystemStore } from './store.mjs';
import { generate, boundedJson, flagEnabled } from './ai.mjs';
import { capabilityRegistry, searchDependency } from './registry.mjs';

function send(res,status,body,requestId) {
  if (res.destroyed || res.writableEnded) return;
  res.writeHead(status,{ 'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','X-Request-Id':requestId,'Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",'Cross-Origin-Resource-Policy':'same-origin' });
  res.end(JSON.stringify({...body,request_id:requestId}));
}
async function readBody(req) {
  requireThat(String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase() === 'application/json','JSON_REQUIRED','Submit bounded JSON.',415);
  requireThat(Number(req.headers['content-length'] ?? 0) <= 96000,'REQUEST_TOO_LARGE','Request body exceeds the limit.',413);
  let bytes = 0; const chunks = [];
  const timeout = setTimeout(() => req.destroy(),5000);
  try { for await (const chunk of req) { bytes += chunk.length; requireThat(bytes <= 96000,'REQUEST_TOO_LARGE','Request body exceeds the limit.',413); chunks.push(chunk); } }
  finally { clearTimeout(timeout); }
  let body;
  try { body = new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(Buffer.concat(chunks)); }
  catch { throw new EcosystemError('INVALID_JSON','Submit valid UTF-8 JSON bytes.'); }
  let input; try { input = JSON.parse(body); } catch { throw new EcosystemError('INVALID_JSON','Request JSON is invalid.'); }
  return {body,input};
}
export function createEcosystemServer({ config = loadConfig(), store = new EcosystemStore(config.dataPath), fetchImpl = fetch } = {}) {
  let active = 0, requests = 0; const buckets = new Map();
  const rateLimit = address => { const now = Date.now(); let entry = buckets.get(address); if (!entry || entry.until <= now) entry = {count:0,until:now+60000}; buckets.set(address,entry); if (++requests % 256 === 0) for (const [key,value] of buckets) if (value.until <= now) buckets.delete(key); return ++entry.count <= 120; };
  const server = http.createServer(async (req,res) => {
    const requestId = randomUUID(); let claims;
    if (!rateLimit(req.socket.remoteAddress ?? 'unknown')) { req.resume(); return send(res,429,{code:'RATE_LIMIT',message:'Too many requests.'},requestId); }
    if (active >= 20) { req.resume(); return send(res,503,{code:'BUSY',message:'The integration service is busy.'},requestId); }
    active++;
    const client = new AbortController(); res.on('close',() => { if (!res.writableEnded) client.abort(); });
    try {
      const url = new URL(req.url ?? '/','http://localhost');
      requireThat(!url.search,'UNSUPPORTED_QUERY','Use the documented JSON body, without query parameters.');
      if (req.method === 'GET' && ['/health/live','/health/ready'].includes(url.pathname)) {
        store.db.prepare('SELECT 1').get();
        return send(res,200,{ready:true,service:'bazaara-ecosystem-api',release:RELEASE,storage:'local-sqlite',workload_auth_configured:Object.keys(config.keys).length > 0},requestId);
      }
      if (req.method === 'GET' && url.pathname === '/v1/capabilities') return send(res,200,capabilityRegistry({config,searchReady:await searchDependency(config,fetchImpl)}),requestId);
      requireThat(['GET','POST'].includes(req.method),'METHOD_NOT_ALLOWED','Use the documented GET or POST method.',405);
      const {body,input} = req.method === 'POST' ? await readBody(req) : {body:'',input:{}};
      const authorization = req.headers.authorization ?? '';
      claims = verifyWorkload(config.keys,authorization.startsWith('Workload ') ? authorization.slice(9) : '',{method:req.method,path:url.pathname,body});
      store.consumeNonce(claims);
      if (req.method === 'POST' && url.pathname === '/v1/events') {
        requireThat(flagEnabled(config,'events.publish',claims),'FEATURE_DISABLED','Event publication is disabled for this rollout context.',503);
        const event = validateEvent(input,claims);
        const result = store.publish({...event,issuer:claims.iss},config.subscriptions);
        store.audit(claims,requestId,'events.publish','accepted',result.id);
        return send(res,result.duplicate ? 200 : 201,result,requestId);
      }
      if (req.method === 'POST' && url.pathname === '/v1/events/claim') {
        exactKeys(input,['boundary','limit']);
        const namespace = boundaryContext(claims,input.boundary,'events:consume');
        requireThat(config.subscriptions.some(subscription => subscription.consumer === claims.iss && subscription.boundaries.includes(input.boundary)),'CONSUMER_NOT_CONFIGURED','This consumer subscription is not configured.',403);
        const limit = input.limit ?? 10; requireThat(Number.isInteger(limit) && limit >= 1 && limit <= 25,'INVALID_LIMIT','Claim between 1 and 25 deliveries.');
        return send(res,200,{deliveries:store.claim(claims.iss,namespace,limit),semantics:'at-least-once'},requestId);
      }
      if (req.method === 'POST' && url.pathname === '/v1/events/ack') {
        exactKeys(input,['boundary','delivery_id','lease_token','success','error_code']);
        const namespace = boundaryContext(claims,input.boundary,'events:consume');
        requireThat(identifier(input.delivery_id) && identifier(input.lease_token) && typeof input.success === 'boolean'
          && (input.error_code === undefined || /^[A-Z][A-Z0-9_]{0,63}$/u.test(input.error_code)),'INVALID_DELIVERY','Provide a delivery ID, lease token and bounded status code.');
        const result = store.acknowledge(input.delivery_id,claims.iss,namespace,input.lease_token,input.success,input.error_code);
        store.audit(claims,requestId,'events.ack',result.status,input.delivery_id); return send(res,200,result,requestId);
      }
      if (req.method === 'POST' && url.pathname === '/v1/events/dead-letters') {
        exactKeys(input,['boundary']); const namespace = boundaryContext(claims,input.boundary,'events:consume');
        return send(res,200,{deliveries:store.deadLetters(claims.iss,namespace)},requestId);
      }
      if (req.method === 'POST' && url.pathname === '/v1/events/replay') {
        exactKeys(input,['boundary','delivery_id']); const namespace = boundaryContext(claims,input.boundary,'events:replay');
        requireThat(identifier(input.delivery_id),'INVALID_DELIVERY','A delivery ID is required.');
        const result = store.replay(input.delivery_id,claims.iss,namespace); store.audit(claims,requestId,'events.replay','accepted',input.delivery_id); return send(res,200,result,requestId);
      }
      if (req.method === 'POST' && url.pathname === '/v1/ai/generate') return send(res,200,await generate(input,claims,{config,store,requestId,fetchImpl,signal:client.signal}),requestId);
      if (req.method === 'GET' && url.pathname === '/v1/ai/usage') { authorize(claims,'quota:read'); return send(res,200,{usage:store.quota(claims),limits:{daily_tokens:config.maxDailyTokens,daily_cost_micros:config.maxDailyCostMicros}},requestId); }
      if (req.method === 'GET' && url.pathname === '/v1/audit') { authorize(claims,'audit:read'); return send(res,200,{events:store.auditRows(claims),retention_days:30,payloads_retained:false},requestId); }
      if (req.method === 'POST' && url.pathname === '/v1/tools/execute') {
        exactKeys(input,['tool_name','boundary','arguments']);
        requireThat(input.tool_name === 'search.query' && input.boundary === 'public','TOOL_BOUNDARY','Only public search is connected; private and enterprise search require separate authorized product indexes.',403);
        authorize(claims,'tool:search:public'); requireThat(flagEnabled(config,'search.query',claims),'FEATURE_DISABLED','Search tools are disabled for this context.',503);
        exactKeys(input.arguments,['q','category','safe','language','country']);
        requireThat(typeof input.arguments.q === 'string' && input.arguments.q.trim().length > 0 && input.arguments.q.length <= 512,'INVALID_TOOL','Provide a bounded public query.');
        requireThat(config.searchOrigin,'TOOL_NOT_CONFIGURED','Connect the fixed Search gateway before using this tool.',503);
        const target = new URL('/v1/search',config.searchOrigin); target.searchParams.set('q',input.arguments.q);
        for (const name of ['category','safe','language','country']) if (input.arguments[name] !== undefined) { requireThat(typeof input.arguments[name] === 'string' && input.arguments[name].length <= 30,'INVALID_TOOL','Tool filters must be bounded strings.'); target.searchParams.set(name,input.arguments[name]); }
        target.searchParams.set('incognito','1');
        const response = await fetchImpl(target,{redirect:'error',signal:AbortSignal.any([client.signal,AbortSignal.timeout(10000)])});
        requireThat(response.ok,'TOOL_UNAVAILABLE','Public Search is unavailable.',502);
        const data = await boundedJson(response,250000); store.audit(claims,requestId,'search.query','completed');
        return send(res,200,{status:'completed',data,side_effects:[],provenance:'Public BSearch gateway; query logging disabled for this tool call.'},requestId);
      }
      throw new EcosystemError('NOT_FOUND','The requested capability does not exist.',404);
    } catch (error) {
      req.resume();
      if (claims) store.audit(claims,requestId,'request',error instanceof EcosystemError ? error.code : 'INTERNAL_ERROR');
      send(res,error instanceof EcosystemError ? error.status : 500,{code:error instanceof EcosystemError ? error.code : 'INTERNAL_ERROR',message:error instanceof EcosystemError ? error.message : 'The integration request could not be completed.'},requestId);
    } finally { active--; }
  });
  server.requestTimeout = 10000; server.headersTimeout = 7000;
  const prune = setInterval(() => store.prune(config.eventRetentionDays),3600000); prune.unref();
  const recover = setInterval(() => store.recoverInterruptedAi(),30000); recover.unref();
  server.on('close',() => { clearInterval(prune); clearInterval(recover); });
  server.ecosystemStore = store;
  return server;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const config = loadConfig(), store = new EcosystemStore(config.dataPath); store.prune(config.eventRetentionDays);
  const server = createEcosystemServer({config,store});
  server.listen(config.port,config.host,() => console.log(JSON.stringify({service:'bazaara-ecosystem-api',release:RELEASE,port:config.port,host:config.host,private_payload_logging:false})));
  const stop = () => server.close(() => { store.close(); process.exit(0); }); process.once('SIGINT',stop); process.once('SIGTERM',stop);
}
