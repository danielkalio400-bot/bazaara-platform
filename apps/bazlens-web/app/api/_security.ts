import type { NextRequest } from 'next/server';

export function serviceOrigin(value: string) {
  const url = new URL(value);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash || (url.protocol !== 'https:' && !(url.protocol === 'http:' && local))) throw new Error('Invalid service origin.');
  return url.origin;
}

export function sameOrigin(request: NextRequest) {
  if (request.headers.get('sec-fetch-site') === 'cross-site') return false;
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    const configured = process.env.BAZLENS_WEB_ORIGIN;
    if (configured) return origin === serviceOrigin(configured);
    // Next may canonicalize request.url to localhost while the browser uses 127.0.0.1.
    // Use the actual Host authority, never client-supplied forwarded host/protocol.
    const host = request.headers.get('host');
    if (!host || host.length > 255 || /[\s,\/\\?#@]/.test(host)) return false;
    const expected = new URL(`${request.nextUrl.protocol}//${host}`);
    return ['http:', 'https:'].includes(expected.protocol) && origin === expected.origin;
  } catch { return false; }
}

export async function boundedText(source: Request | Response, limit: number, timeout = 10_000) {
  const declared = source.headers.get('content-length');
  if (declared && (!/^\d+$/.test(declared) || Number(declared) > limit)) {
    await source.body?.cancel();
    throw new Error('Body exceeds its limit.');
  }
  if (!source.body) return '';
  const reader = source.body.getReader(), chunks: Uint8Array[] = [];
  let size = 0, timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => { reject(new Error('Body read timed out.')); void reader.cancel().catch(() => {}); }, timeout);
  });
  try {
    for (;;) {
      const { done, value } = await Promise.race([reader.read(), expired]);
      if (done) break;
      size += value.byteLength;
      if (size > limit) { await reader.cancel(); throw new Error('Body exceeds its limit.'); }
      chunks.push(value);
    }
    return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, size));
  } finally { clearTimeout(timer); reader.releaseLock(); }
}
