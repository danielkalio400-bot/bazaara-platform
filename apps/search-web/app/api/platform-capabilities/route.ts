import { NextRequest } from 'next/server';
import { searchJson } from '../search/_gateway';

export const dynamic = 'force-dynamic';

/** Public readiness only. Browser identities and search terms are never delegated. */
export async function GET(request: NextRequest) {
  if (new URL(request.url).search) return searchJson({ code: 'INVALID_PARAMETER', message: 'Capability status does not accept search parameters.' }, { status: 400 });
  try {
    const origin = new URL(process.env.BAZAARA_ECOSYSTEM_API_ORIGIN || 'http://127.0.0.1:4032');
    const local = ['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname);
    if (origin.username || origin.password || origin.search || origin.hash || origin.pathname !== '/' || !(origin.protocol === 'https:' || origin.protocol === 'http:' && local)) throw new Error('Invalid service origin');
    const response = await fetch(new URL('/v1/capabilities', origin), { cache: 'no-store', redirect: 'error', headers: { Accept: 'application/json' }, signal: AbortSignal.any([request.signal, AbortSignal.timeout(3000)]) });
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json') || !response.body) throw new Error('Capability status unavailable');
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = []; let size = 0;
    try {
      while (true) { const part = await reader.read(); if (part.done) break; size += part.value.byteLength; if (size > 200_000) { await reader.cancel(); throw new Error('Capability status too large'); } chunks.push(part.value); }
    } finally { reader.releaseLock(); }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const body: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Invalid capability status');
    const raw = body as Record<string, unknown>;
    if (!Array.isArray(raw.capabilities)) throw new Error('Invalid capability registry');
    const capabilities = raw.capabilities.slice(0, 64).flatMap((value: unknown) => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
      const item = value as Record<string, unknown>;
      if (typeof item.id !== 'string' || !/^[a-z0-9._:-]{1,100}$/iu.test(item.id) || !['available', 'not_configured', 'dependency_unavailable', 'limited'].includes(String(item.status))) return [];
      return [{ id: item.id, status: item.status }];
    });
    return searchJson({ ready: raw.ready === true, release: typeof raw.release === 'string' ? raw.release.slice(0, 80) : undefined, capabilities }, { status: 200 });
  } catch {
    return searchJson({ ready: false, code: 'CAPABILITIES_UNAVAILABLE', message: 'Shared service status is unavailable.' }, { status: 503 });
  }
}
