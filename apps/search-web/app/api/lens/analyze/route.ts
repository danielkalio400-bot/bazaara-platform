import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const headers = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' };
const MAX_UPLOAD_BYTES = 9_000_000;
const MAX_RESPONSE_BYTES = 160_000;

class BodyLimitError extends Error {}

/** Limit bytes while reading, before either multipart or JSON parsing allocates a body. */
async function readLimited(body: ReadableStream<Uint8Array> | null, maximum: number, signal: AbortSignal) {
  signal.throwIfAborted();
  if (!body) return new Uint8Array();
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  const cancel = () => { void reader.cancel(signal.reason).catch(() => {}); };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    while (true) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      size += value.byteLength;
      if (size > maximum) throw new BodyLimitError('Body exceeds its byte limit.');
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return bytes;
  } catch (error) {
    void reader.cancel(error).catch(() => {});
    throw error;
  } finally {
    signal.removeEventListener('abort', cancel);
    reader.releaseLock();
  }
}

async function upstreamJson(response: Response, signal: AbortSignal) {
  if (Number(response.headers.get('content-length') || 0) > MAX_RESPONSE_BYTES) {
    void response.body?.cancel().catch(() => {});
    throw new BodyLimitError('BazLens response exceeds its byte limit.');
  }
  if (!response.headers.get('content-type')?.toLowerCase().includes('application/json')) {
    void response.body?.cancel().catch(() => {});
    throw new Error('BazLens did not return JSON.');
  }
  const bytes = await readLimited(response.body, MAX_RESPONSE_BYTES, signal);
  const payload: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('Invalid BazLens response.');
  return payload;
}

function cancelled(request: NextRequest) {
  return request.signal.aborted
    ? NextResponse.json({ message: 'BazLens request was cancelled.' }, { status: 499, headers })
    : null;
}

function upstreamUrl() {
  const raw = process.env.BAZLENS_WEB_ORIGIN?.trim() || 'http://127.0.0.1:3041';
  try {
    const url = new URL('/api/analyze', raw);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  const target = upstreamUrl();
  if (!target) return NextResponse.json({ configured: false }, { status: 503, headers });
  try {
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(3000)]);
    signal.throwIfAborted();
    const response = await fetch(target, { cache: 'no-store', redirect: 'error', signal });
    const payload = await upstreamJson(response, signal);
    return NextResponse.json(payload, { status: response.status, headers });
  } catch {
    const cancellation = cancelled(request);
    if (cancellation) return cancellation;
    return NextResponse.json({ configured: false, message: 'BazLens is unavailable.' }, { status: 502, headers });
  }
}

export async function POST(request: NextRequest) {
  const origin = request.headers.get('origin');
  if (origin !== null) {
    try {
      if (new URL(origin).origin !== new URL(request.url).origin) throw new Error('Foreign origin.');
    } catch {
      return NextResponse.json({ message: 'Submit images from Bazaara Search.' }, { status: 403, headers });
    }
  }
  const target = upstreamUrl();
  if (!target) return NextResponse.json({ message: 'BazLens origin is not configured.' }, { status: 503, headers });

  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > MAX_UPLOAD_BYTES) {
    void request.body?.cancel().catch(() => {});
    return NextResponse.json({ message: 'Image exceeds the 8 MB limit.' }, { status: 413, headers });
  }
  const contentType = request.headers.get('content-type') || '';
  if (!/^multipart\/form-data(?:;|$)/iu.test(contentType)) {
    return NextResponse.json({ message: 'Expected multipart image input.' }, { status: 415, headers });
  }

  let incoming: FormData;
  try {
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(15_000)]);
    const bytes = await readLimited(request.body, MAX_UPLOAD_BYTES, signal);
    incoming = await new Response(bytes, { headers: { 'Content-Type': contentType } }).formData();
  } catch (error) {
    const cancellation = cancelled(request);
    if (cancellation) return cancellation;
    if (error instanceof BodyLimitError) return NextResponse.json({ message: 'Image exceeds the 8 MB limit.' }, { status: 413, headers });
    if (error instanceof Error && error.name === 'TimeoutError') return NextResponse.json({ message: 'Image upload took too long. Please retry.' }, { status: 408, headers });
    return NextResponse.json({ message: 'Expected multipart image input.' }, { status: 400, headers });
  }

  const image = incoming.get('image');
  const mode = String(incoming.get('mode') || 'similar');
  if (incoming.getAll('image').length !== 1 || incoming.getAll('mode').length > 1 || !(image instanceof File) || image.size === 0 || image.size > 8 * 1024 * 1024 || !['image/jpeg','image/png','image/webp','image/gif'].includes(image.type)) {
    return NextResponse.json({ message: 'Choose a PNG, JPEG, WebP or GIF image under 8 MB.' }, { status: 400, headers });
  }
  if (!['similar','text','objects'].includes(mode)) {
    return NextResponse.json({ message: 'Unsupported BazLens analysis mode.' }, { status: 400, headers });
  }

  const outbound = new FormData();
  outbound.append('image', image, image.name.slice(0, 90));
  outbound.append('mode', mode);

  try {
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(22000)]);
    signal.throwIfAborted();
    const response = await fetch(target, {
      method: 'POST',
      body: outbound,
      cache: 'no-store',
      redirect: 'error',
      signal,
      headers: { Accept: 'application/json' },
    });
    const payload = await upstreamJson(response, signal);
    return NextResponse.json(payload, { status: response.status, headers });
  } catch {
    const cancellation = cancelled(request);
    if (cancellation) return cancellation;
    return NextResponse.json({ message: 'Could not reach BazLens. Check port 3041 or BAZLENS_WEB_ORIGIN.' }, { status: 502, headers });
  }
}
