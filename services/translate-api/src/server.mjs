import {fileSync} from '../../../packages/platform-sync/src/node-file.mjs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import http from 'node:http';
import {timingSafeEqual} from 'node:crypto';
import {list, create, remove, ready} from './store.mjs';
import {providerEndpoint, release, translate} from './provider.mjs';
const port = Number(process.env.PORT || 4039);
function json(res, status, data) { res.writeHead(status, {'content-type':'application/json; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff'}); res.end(JSON.stringify({...data, release})); }
async function body(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) throw Object.assign(Error('Use application/json.'), {status:415});
  const chunks = []; let bytes = 0;
  for await (const chunk of req) { bytes += chunk.length; if (bytes > 32768) throw Object.assign(Error('Payload too large.'), {status:413}); chunks.push(chunk); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw Object.assign(Error('Expected a JSON request body.'), {status:400}); }
}
export function createServer() {
  const server = http.createServer(async (req, res) => {
    try {
      const u = new URL(req.url || '/', 'http://localhost');if(await fileSync(req,res,{root:process.env.DATA_DIR||'.data',secret:process.env.PRODUCT_INTERNAL_SECRET||''}))return;
      if (req.method === 'GET' && u.pathname === '/health/live') return json(res, 200, {ok:true,service:'translate-api'});
      if (req.method === 'GET' && u.pathname === '/health/ready') { const configured=(process.env.PRODUCT_INTERNAL_SECRET||'').length>=32&&process.env.PRODUCT_INTERNAL_SECRET!=='REPLACE_WITH_RANDOM_SECRET'; const storage=await ready(); return json(res, configured&&storage?200:503, {ok:configured&&storage,service:'translate-api',storage:storage?'local-alpha':'unavailable',configured,translationConfigured:providerEndpoint() !== null,capabilities:{offlinePacks:false,documentLayoutPreservation:false,transliteration:false,dictionary:false}}); }
      const secret = process.env.PRODUCT_INTERNAL_SECRET || '';
      const presented = req.headers['x-bazaara-internal'];
      const verified = typeof presented === 'string' && Buffer.byteLength(presented) === Buffer.byteLength(secret) && timingSafeEqual(Buffer.from(presented), Buffer.from(secret));
      if (secret.length < 32 || secret === 'REPLACE_WITH_RANDOM_SECRET' || !verified) return json(res, 401, {error:'unauthorized'});
      if (req.method === 'POST' && u.pathname === '/api/v1/translate') return json(res, 200, await translate(await body(req)));
      const user = req.headers['x-bazaara-user'];
      if (typeof user !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._:@-]{0,199}$/.test(user)) return json(res, 401, {error:'Authenticated user is required.'});
      if (req.method === 'GET' && u.pathname === '/api/v1/items') return json(res, 200, {items:await list(user)});
      if (req.method === 'POST' && u.pathname === '/api/v1/items') return json(res, 201, {item:await create(user, await body(req))});
      const m = u.pathname.match(/^\/api\/v1\/items\/([^/]+)$/);
      if (req.method === 'DELETE' && m) { const ok = await remove(user, decodeURIComponent(m[1])); return json(res, ok ? 200 : 404, {ok}); }
      return json(res, 404, {error:'not found'});
    } catch (e) { return json(res, Number(e?.status) || 400, {error:e instanceof Error ? e.message : 'request failed'}); }
  });
  server.requestTimeout = 15000; server.headersTimeout = 10000;
  return server;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) createServer().listen(port, '127.0.0.1', () => console.log('[BAZAARA] Translate API listening on http://127.0.0.1:' + port));
