import type { NextRequest } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ path: string[] }> };
const hopHeaders = ['connection', 'keep-alive', 'transfer-encoding', 'te', 'trailer', 'upgrade', 'host', 'content-length'];

async function forward(request: NextRequest, context: Context) {
  const { path } = await context.params;
  if (path[0] !== 'v1' || path.some(part => !part || /[\\/?#]/.test(part) || part === '.' || part === '..')) {
    return Response.json({ error: { code: 'NOT_FOUND', message: 'Endpoint unavailable' } }, { status: 404 });
  }
  const base = process.env.BCHAT_API_BASE_URL?.trim() || 'http://127.0.0.1:4000';
  let target: URL;
  try {
    target = new URL(base);
    if (!['http:', 'https:'].includes(target.protocol) || target.username || target.password || target.origin === request.nextUrl.origin) throw Error();
    target.pathname = target.pathname.replace(/\/$/, '') + '/' + path.map(encodeURIComponent).join('/');
    target.search = request.nextUrl.search;
  } catch {
    return Response.json({ error: { code: 'BCHAT_CONFIGURATION', message: 'BChat server configuration needs attention' } }, { status: 503 });
  }
  const headers = new Headers(request.headers);
  for (const name of hopHeaders) headers.delete(name);
  if (['GET', 'HEAD'].includes(request.method) && !headers.has('origin')) {
    let origin = request.nextUrl.origin;
    try { origin = new URL(request.headers.get('referer') || `${request.nextUrl.protocol}//${request.headers.get('host')}`).origin; } catch {}
    headers.set('origin', origin);
  }
  headers.set('accept-encoding', 'identity');
  const stream = path.join('/').endsWith('/sync/stream');
  const timeout = stream ? null : AbortSignal.timeout(120_000);
  try {
    const init: RequestInit & { duplex?: 'half' } = {
      method: request.method, headers, redirect: 'manual', cache: 'no-store',
      signal: timeout ? AbortSignal.any([request.signal, timeout]) : request.signal,
    };
    if (!['GET', 'HEAD'].includes(request.method)) { init.body = request.body; init.duplex = 'half'; }
    const response = await fetch(target, init);
    const responseHeaders = new Headers(response.headers);
    for (const name of [...hopHeaders, 'content-encoding', 'access-control-allow-origin', 'access-control-allow-credentials']) responseHeaders.delete(name);
    responseHeaders.set('cache-control', 'private, no-store');
    return new Response(response.body, { status: response.status, headers: responseHeaders });
  } catch {
    const timedOut = timeout?.aborted;
    return Response.json({ error: {
      code: timedOut ? 'BCHAT_TIMEOUT' : 'BCHAT_UNAVAILABLE',
      message: timedOut ? 'BChat took too long to respond. Try again.' : 'Cannot reach the BChat server. Try again shortly.',
    } }, { status: timedOut ? 504 : 503 });
  }
}

export { forward as GET, forward as POST, forward as PUT, forward as PATCH, forward as DELETE, forward as HEAD, forward as OPTIONS };

