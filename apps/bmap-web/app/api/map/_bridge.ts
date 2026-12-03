import { NextRequest, NextResponse } from 'next/server';

const responseHeaders = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' };
const json = (value: unknown, status = 200) => NextResponse.json(value, { status, headers: responseHeaders });
function endpoint(value: string) {
  const url = new URL(value); const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash || (url.protocol !== 'https:' && !(url.protocol === 'http:' && local))) throw Error('Invalid service origin.');
  return url.origin;
}
async function bounded(stream: ReadableStream<Uint8Array> | null, max: number) {
  if (!stream) return ''; const reader = stream.getReader(); const chunks: Uint8Array[] = []; let size = 0;
  try { for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > max) { await reader.cancel(); throw Error('Response too large.'); } chunks.push(value); } }
  finally { reader.releaseLock(); }
  const data = new Uint8Array(size); let at = 0; for (const chunk of chunks) { data.set(chunk, at); at += chunk.byteLength; }
  return new TextDecoder('utf-8', { fatal: true }).decode(data);
}
export async function bridgeMap(request: NextRequest, path: string, params = new URLSearchParams()) {
  const method = request.method;
  const privatePath = /^\/(?:saved(?:\/plc_[a-zA-Z0-9_-]{8,60})?|contributions|items(?:\/[a-zA-Z0-9-]{1,80})?|collections(?:\/col_[a-zA-Z0-9-]+(?:\/places(?:\/plc_[a-zA-Z0-9_-]{8,60})?)?)?|developer-keys(?:\/key_[a-zA-Z0-9-]+)?)$/.test(path);
  const publicPath = /^\/(?:capabilities|search|autocomplete|nearby|reverse|pins|routes|layers|offline\/places|places\/plc_[a-zA-Z0-9_-]{8,60})$/.test(path);
  if (!privatePath && !publicPath) return json({ error: 'Map endpoint is unavailable.' }, 404);
  if (!['GET', 'POST', 'DELETE'].includes(method) || (!privatePath && method !== 'GET' && !(path === '/routes' && method === 'POST'))) return json({ error: 'Method not supported.' }, 405);
  if (method !== 'GET') {
    const origin = request.headers.get('origin');
    let expected='';try{const host=request.headers.get('host');if(host&&!/[\s,\/\\?#@]/.test(host))expected=new URL(`${request.nextUrl.protocol}//${host}`).origin;}catch{}
    if (!origin||request.headers.get('sec-fetch-site') === 'cross-site'||origin!==expected) return json({ error: 'Cross-site request rejected.' }, 403);
  }
  const allowed = new Set(['q','bbox','lat','lon','lng','radius','category','limit','geocode','pin']);
  for (const key of params.keys()) if (!allowed.has(key) || params.getAll(key).length !== 1) return json({ error: 'Invalid map query.' }, 400);
  if (params.toString().length > 1600) return json({ error: 'Map query is too long.' }, 400);
  try {
    const mapOrigin = endpoint(process.env.PRODUCT_API_ORIGIN || 'http://127.0.0.1:4038');
    const headers = new Headers({ accept: 'application/json' });
    if (privatePath) {
      const cookieName = process.env.BAZID_COOKIE_NAME || 'bazid_session'; const cookie = request.cookies.get(cookieName)?.value;
      const authorization = request.headers.get('authorization');
      if ((!cookie && !authorization) || !process.env.PRODUCT_INTERNAL_SECRET) return json({ error: 'Sign in with BazID to access your map account.' }, 401);
      const identityHeaders = new Headers({ accept: 'application/json' });
      if (cookie) identityHeaders.set('cookie', `${cookieName}=${encodeURIComponent(cookie)}`);
      if (authorization?.startsWith('Bearer ') && authorization.length <= 2048) identityHeaders.set('authorization', authorization);
      const identity = await fetch(endpoint(process.env.BAZID_API_ORIGIN || 'http://127.0.0.1:4000') + '/v1/bazid/me', { headers: identityHeaders, cache: 'no-store', redirect: 'error', signal: AbortSignal.any([request.signal, AbortSignal.timeout(8000)]) });
      if (!identity.ok) return json({ error: 'Your BazID session could not be verified.' }, identity.status === 401 ? 401 : 503);
      const profile: unknown = JSON.parse(await bounded(identity.body, 65_536)); const user = (profile as { user?: { id?: unknown } }).user;
      if (typeof user?.id !== 'string' || !/^[a-zA-Z0-9._:-]{1,128}$/.test(user.id)) return json({ error: 'Your BazID session could not be verified.' }, 401);
      headers.set('x-bazaara-internal', process.env.PRODUCT_INTERNAL_SECRET); headers.set('x-bazaara-user', user.id);
    }
    let body: string | undefined;
    if (method === 'POST') { body = await bounded(request.body, 32_768); headers.set('content-type', 'application/json'); }
    const upstream = await fetch(`${mapOrigin}/v1${path}${params.size ? '?' + params.toString() : ''}`, { method, headers, body, cache: 'no-store', redirect: 'error', signal: AbortSignal.any([request.signal, AbortSignal.timeout(15_000)]) });
    const data = await bounded(upstream.body, path==='/offline/places'?6_000_000:2_000_000);
    return new NextResponse(data, { status: upstream.status, headers: { ...responseHeaders, 'content-type': 'application/json; charset=utf-8' } });
  } catch { return json({ error: 'BMap is temporarily unavailable. Start the map service and check its configured data sources.' }, 503); }
}
