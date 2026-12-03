function apiBase() {
  const url = new URL(process.env.API_BASE_URL ?? process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:4000");
  if (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) url.hostname = "127.0.0.1";
  return url.href.replace(/\/$/, "");
}

export class AuthBodyLimitError extends Error {}
export function bazIdBrowserOriginAllowed(request: Request) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return false;
  const origin = request.headers.get("origin"); if (!origin) return true;
  try {
    const requestUrl = new URL(request.url);
    const host = request.headers.get("host");
    // Next can canonicalize request.url to localhost while a browser uses 127.0.0.1.
    // Host remains the browser's authority; arbitrary forwarded-host values are not used.
    const browserOrigin = host ? new URL(`${requestUrl.protocol}//${host}`).origin : requestUrl.origin;
    return origin === browserOrigin;
  } catch { return false; }
}
export async function readBoundedAuthBody(body: ReadableStream<Uint8Array> | null, limit = 65_536) {
  if (!body) return new Uint8Array();
  const reader = body.getReader(); const chunks: Uint8Array[] = []; let length = 0;
  while (true) {
    const result = await reader.read(); if (result.done) break;
    length += result.value.byteLength;
    if (length > limit) { await reader.cancel(); throw new AuthBodyLimitError("Request is too large"); }
    chunks.push(result.value);
  }
  const bytes = new Uint8Array(length); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

export async function proxyBazId(request: Request, path: string) {
  const method = request.method.toUpperCase();
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    if (!bazIdBrowserOriginAllowed(request)) {
      return Response.json({ error: { message: "Cross-site request rejected" } }, { status: 403, headers: { "cache-control": "no-store" } });
    }
  }
  const headers = new Headers();
  const contentType = request.headers.get("content-type");
  const cookie = request.headers.get("cookie");
  const userAgent = request.headers.get("user-agent");
  const origin =
    request.headers.get("origin") ??
    (() => {
      try {
        return new URL(request.url).origin;
      } catch {
        return null;
      }
    })();
  const referer = request.headers.get("referer");
  if (contentType) headers.set("content-type", contentType);
  if (cookie) headers.set("cookie", cookie);
  if (origin) headers.set("origin", origin);
  if (referer) headers.set("referer", referer);
  if (userAgent) headers.set("user-agent", userAgent);
  const recoveryToken = request.headers.get("x-recovery-token");
  if(recoveryToken&&path.startsWith("/v1/bazid/recovery/requests/"))headers.set("x-recovery-token",recoveryToken);

  const size = Number(request.headers.get("content-length") ?? "0");
  if (!Number.isFinite(size) || size > 65_536) return Response.json({ error: { message: "Request is too large" } }, { status: 413 });
  let body: Uint8Array | undefined;
  if (method !== "GET" && method !== "HEAD" && request.body) {
    try { body = await readBoundedAuthBody(request.body); }
    catch (cause) { return Response.json({ error: { message: cause instanceof AuthBodyLimitError ? "Request is too large" : "Could not read request" } }, { status: cause instanceof AuthBodyLimitError ? 413 : 400, headers: { "cache-control": "no-store" } }); }
  }

  try {
  const upstream = await fetch(`${apiBase()}${path}`, {
    method,
    headers,
    body: body as BodyInit | undefined,
    cache: "no-store",
    redirect: "manual",
    signal: AbortSignal.any([request.signal, AbortSignal.timeout(20_000)]),
  });

  const responseHeaders = new Headers({ "cache-control": "no-store" });
  const upstreamType = upstream.headers.get("content-type");
  if (upstreamType) responseHeaders.set("content-type", upstreamType);

  const setCookies = (upstream.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie?.() ?? [];
  if (setCookies.length) {
    for (const value of setCookies) responseHeaders.append("set-cookie", value);
  } else {
    const singleCookie = upstream.headers.get("set-cookie");
    if (singleCookie) responseHeaders.append("set-cookie", singleCookie);
  }

  return new Response(upstream.status === 204 ? null : await readBoundedAuthBody(upstream.body, 1_048_576) as BodyInit, {
    status: upstream.status,
    headers: responseHeaders,
  });
  } catch {
    return Response.json({ error: { message: "BazID is temporarily unavailable. Try again when the identity service is running." } }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
