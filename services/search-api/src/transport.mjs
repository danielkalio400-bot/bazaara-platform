import { SearchError } from './search.mjs';

/** Bound decoded upstream bytes even if Content-Length is absent or misleading. */
export async function readJsonResponse(response, { maxBytes = 1_000_000, code = 'UPSTREAM_INVALID_RESPONSE', message = 'The connected service returned an invalid response.' } = {}) {
  const invalid = () => new SearchError(code, message, 502);
  try {
    if (Number(response.headers?.get?.('content-length') || 0) > maxBytes) { await response.body?.cancel?.(); throw invalid(); }
    let payload;
    if (response.body?.getReader) {
      const reader = response.body.getReader();
      const chunks = []; let size = 0;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > maxBytes) { await reader.cancel(); throw invalid(); }
          chunks.push(value);
        }
      } finally { reader.releaseLock(); }
      payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } else if (typeof response.text === 'function') {
      const raw = await response.text();
      if (Buffer.byteLength(raw, 'utf8') > maxBytes) throw invalid();
      payload = JSON.parse(raw);
    } else {
      // Test transports and SDK responses may supply JSON directly.
      payload = await response.json();
      if (Buffer.byteLength(JSON.stringify(payload), 'utf8') > maxBytes) throw invalid();
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw invalid();
    return payload;
  } catch { throw invalid(); }
}

export function configuredServiceOrigin(value, code = 'SOURCE_CONFIGURATION') {
  if (!value?.trim()) return null;
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || !['', '/'].includes(url.pathname)) throw new Error();
    return url.origin;
  } catch { throw new SearchError(code, 'A connected public service origin is invalid.', 503); }
}
