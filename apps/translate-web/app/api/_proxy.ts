import {NextRequest, NextResponse} from 'next/server';
import {boundedText, release} from '../../../../services/translate-api/src/provider.mjs';
export function serviceOrigin(raw: string) {
  const u = new URL(raw);
  if (u.username || u.password || u.search || u.hash || u.pathname !== '/' || (u.protocol !== 'https:' && !(u.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(u.hostname)))) throw Error('Invalid service origin');
  return u.origin;
}
export function sameOrigin(req: NextRequest) {
  try { const configured=serviceOrigin(process.env.TRANSLATE_WEB_ORIGIN || 'http://localhost:3039'); const url=new URL(configured); const allowed=[configured]; if(['localhost','127.0.0.1','[::1]'].includes(url.hostname)){for(const host of ['localhost','127.0.0.1','[::1]']){url.hostname=host;allowed.push(url.origin);}} return allowed.includes(req.headers.get('origin')||'') && req.headers.get('sec-fetch-site') !== 'cross-site'; } catch { return false; }
}
const fail = (message: string, status: number) => NextResponse.json({message, error: message, release}, {status, headers: {'cache-control': 'private, no-store'}});
export async function relay(req: NextRequest, path: string) {
  if (req.method !== 'GET' && !sameOrigin(req)) return fail('Origin rejected.', 403);
  const secret = process.env.PRODUCT_INTERNAL_SECRET;
  if (!secret || secret.length < 32 || secret === 'REPLACE_WITH_RANDOM_SECRET') return fail('Your translation library is not connected.', 503);
  let api: string, platform: string;
  try { api = serviceOrigin(process.env.PRODUCT_API_ORIGIN || 'http://127.0.0.1:4039'); platform = serviceOrigin(process.env.PLATFORM_API_ORIGIN || 'http://127.0.0.1:4000'); } catch { return fail('Configure valid service origins.', 503); }
  if (!req.headers.get('cookie')) return fail('Sign in with BazID to use your translation library.', 401);
  let user: string;
  try {
    const identity = await fetch(platform + '/v1/bazid/me', {headers: {cookie: req.headers.get('cookie')!, accept: 'application/json'}, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(6000)});
    if (!identity.ok) { await identity.body?.cancel(); return fail('Sign in with BazID to continue.', identity.status === 401 ? 401 : 502); }
    const me = JSON.parse(await boundedText(identity, 65536));
    user = me.user?.id;
    if (typeof user !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._:@-]{0,199}$/.test(user)) throw Error();
  } catch { return fail('BazID is unavailable. Your text is preserved.', 502); }
  let body: string | undefined;
  if (req.method === 'POST') {
    if (!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type') || '')) return fail('Use application/json.', 415);
    try { body = await boundedText(req); } catch { return fail('Request is too large or incomplete.', 413); }
  }
  try {
    const out = await fetch(api + path, {method: req.method, headers: {'content-type': 'application/json', 'x-bazaara-internal': secret, 'x-bazaara-user': user}, body, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(12000)});
    return new NextResponse(await boundedText(out, 8 * 1024 * 1024), {status: out.status, headers: {'content-type': 'application/json', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff'}});
  } catch { return fail('The translation library is unavailable. Your text is preserved.', 502); }
}
