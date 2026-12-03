import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';

const responseHeaders = { 'Cache-Control': 'no-store, private', 'X-Content-Type-Options': 'nosniff' };
export function searchJson(body: unknown, init: {status:number;headers?:Record<string,string>}) {
  const payload = body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string,unknown> : {code:'SEARCH_INVALID_RESPONSE',message:'The service returned an invalid response.'};
  const requestId = typeof payload.requestId === 'string' && /^[0-9a-f-]{36}$/iu.test(payload.requestId) ? payload.requestId : randomUUID();
  return NextResponse.json({...payload,requestId},{...init,headers:{...responseHeaders,...init.headers,'X-Request-Id':requestId}});
}
const allowed = new Set(['q','category','page','safe','country','site','freshnessDays','freshness','time','language','mode','limit','sort','filetype','after','before','imageSize','imageOrientation','imageType','incognito','source']);

async function boundedResponseText(response: Response, maximum = 2_000_000): Promise<string> {
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maximum) {
    await response.body?.cancel(); throw new Error('SEARCH_PAYLOAD_TOO_LARGE');
  }
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maximum) { await reader.cancel(); throw new Error('SEARCH_PAYLOAD_TOO_LARGE'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

/** Server-configured origin only; no credentials, cookies or forwarded client IP leave this route. */
export async function proxySearch(req: NextRequest, path: '/v1/search' | '/v1/suggest' | '/v1/overview' | '/v1/status') {
  try {
    const origin = new URL(process.env.BAZAARA_SEARCH_API || process.env.SEARCH_API_ORIGIN || 'http://127.0.0.1:4020');
    if (!['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password || origin.search || origin.hash) return searchJson({ code: 'SEARCH_CONFIGURATION', message: 'Search service configuration is invalid.' }, { status: 503, headers: responseHeaders });
    const source = new URL(req.url);
    if (path === '/v1/status' && source.search) return searchJson({ code: 'INVALID_PARAMETER', message: 'Source status does not accept search parameters.' }, { status: 400 });
    const target = new URL(path, origin.origin);
    for (const [key, value] of source.searchParams) {
      if (!allowed.has(key)) return searchJson({ code: 'INVALID_PARAMETER', message: `Unsupported search parameter: ${key}.` }, { status: 400, headers: responseHeaders });
      target.searchParams.append(key, value);
    }
    const response = await fetch(target, { cache: 'no-store', headers: { Accept: 'application/json' }, signal: AbortSignal.any([req.signal, AbortSignal.timeout(path === '/v1/overview' ? 25_000 : path === '/v1/search' ? 24_000 : 10_000)]), redirect: 'error' });
    if (!response.headers.get('content-type')?.includes('application/json')) return searchJson({ code: 'SEARCH_INVALID_RESPONSE', message: 'Search returned an invalid response.' }, { status: 502, headers: responseHeaders });
    const text = await boundedResponseText(response);
    let body: unknown;
    try { body = JSON.parse(text); } catch { return searchJson({ code: 'SEARCH_INVALID_RESPONSE', message: 'Search returned invalid JSON.' }, { status: 502, headers: responseHeaders }); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return searchJson({ code: 'SEARCH_INVALID_RESPONSE', message: 'Search returned an invalid response.' }, { status: 502, headers: responseHeaders });
    return searchJson(body, { status: response.status, headers: { ...responseHeaders, ...(response.headers.get('x-request-id') ? { 'X-Request-Id': response.headers.get('x-request-id')! } : {}) } });
  } catch (error) {
    if (error instanceof Error && (error.message === 'SEARCH_PAYLOAD_TOO_LARGE' || error instanceof TypeError && /encoded data|encoding/iu.test(error.message))) return searchJson({ code: 'SEARCH_INVALID_RESPONSE', message: 'Search returned an invalid or oversized response.' }, { status: 502, headers: responseHeaders });
    const timedOut = error instanceof Error && ['TimeoutError','AbortError'].includes(error.name);
    return searchJson({ code: timedOut ? 'SEARCH_TIMEOUT' : 'SEARCH_UNAVAILABLE', message: timedOut ? 'The search service took too long to respond. Please retry.' : 'The search service is unavailable. Start the Bazaara Search services and try again.' }, { status: timedOut ? 504 : 503, headers: responseHeaders });
  }
}
