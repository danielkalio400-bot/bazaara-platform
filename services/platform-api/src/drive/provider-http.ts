import { AppError } from "../errors.js";

export function providerURL(value: string | undefined, live: boolean) {
  try {
    if (!value) throw Error();
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.hash || (live && url.protocol !== 'https:')) throw Error();
    return url;
  } catch { throw new AppError("CONFIGURATION_REQUIRED", "Configure a secure Drive provider endpoint", 503); }
}

// Never put provider response bodies, request credentials, or phone numbers into errors.
export async function providerJSON(url: URL | string, init: RequestInit = {}, limit = 2_000_000): Promise<unknown> {
  try {
    const response = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(8000) });
    if (!response.ok || !response.body) throw Error();
    const reader = response.body.getReader(); const chunks: Uint8Array[] = []; let size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read(); if (done) break;
        size += value.byteLength; if (size > limit) throw Error(); chunks.push(value);
      }
    } finally { await reader.cancel().catch(() => undefined); reader.releaseLock(); }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch { throw new AppError("PROVIDER_UNAVAILABLE", "The Drive provider could not confirm this request. Please try again later.", 503); }
}
