/** Server requests: retry loopback aliases only after a failed connection. */
export function serviceOrigin(value) {
  const url = new URL(value);
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash ||
      (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname))))
    throw Error('Invalid shared service address.');
  return url.origin;
}
function connectionFailure(error) {
  const pending = [error], seen = new Set();
  while (pending.length) {
    const item = pending.pop();
    if (!item || seen.has(item)) continue;
    seen.add(item);
    if (['ECONNREFUSED','ENOTFOUND','EAI_AGAIN','EHOSTUNREACH','ENETUNREACH'].includes(item.code)) return true;
    if (item.cause) pending.push(item.cause);
    if (Array.isArray(item.errors)) pending.push(...item.errors);
  }
  return false;
}
export async function fetchService(base, route, options = {}, fetcher = fetch) {
  const origin = serviceOrigin(base), url = new URL(origin);
  if (typeof route !== 'string' || !route.startsWith('/') || route.startsWith('//') || /[\\\r\n]/.test(route)) throw Error('Invalid service path.');
  const origins = [origin];
  const repeatable = options.body == null || typeof options.body === 'string' || options.body instanceof Uint8Array || options.body instanceof URLSearchParams;
  if (repeatable && url.protocol === 'http:') {
    for (const host of ['localhost','127.0.0.1','[::1]']) {
      const alias = new URL(origin); alias.hostname = host;
      if (!origins.includes(alias.origin)) origins.push(alias.origin);
    }
  }
  for (let i = 0; i < origins.length; i++) {
    options.signal?.throwIfAborted();
    try { return await fetcher(origins[i] + route, {...options, redirect:'error'}); }
    catch (error) {
      if (options.signal?.aborted || i === origins.length - 1 || !connectionFailure(error)) throw error;
    }
  }
}
