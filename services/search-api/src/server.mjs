import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { parseSearch, SearchError } from './search.mjs';
import { searchGateway, gatewayStatus, searchOverview, privateQuery } from './gateway.mjs';
import { submitReport } from './reports.mjs';
import { suggestOwned } from './owned.mjs';

const IP_WINDOW_MS = 60_000;
const REQUESTS_PER_WINDOW = 30;
const MAX_CONCURRENT = 20;
const ipBuckets = new Map();
let active = 0;
let seenRequests = 0;

function json(res, status, body, moreHeaders = {}) {
  const requestId = typeof body?.requestId === 'string' ? body.requestId : randomUUID();
  res.writeHead(status, {
    'X-Request-Id': requestId,
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, private',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    'X-Frame-Options': 'DENY',
    'Cross-Origin-Resource-Policy': 'same-origin',
    ...moreHeaders,
  });
  res.end(JSON.stringify({ ...body, requestId }));
}

function withinLimit(address) {
  const now = Date.now();
  const existing = ipBuckets.get(address);
  const next = !existing || existing.expires <= now ? { count: 1, expires: now + IP_WINDOW_MS } : existing;
  if (next === existing) next.count += 1;
  ipBuckets.set(address, next);
  if (++seenRequests % 512 === 0) {
    for (const [key, bucket] of ipBuckets) if (bucket.expires < now) ipBuckets.delete(key);
  }
  return next.count <= REQUESTS_PER_WINDOW;
}

function readReportBody(req) {
  if (!String(req.headers['content-type'] ?? '').toLowerCase().startsWith('application/json')) { req.resume(); return Promise.reject(new SearchError('INVALID_REPORT', 'Submit the report as JSON.', 415)); }
  if (Number(req.headers['content-length'] || 0) > 20_000) { req.resume(); return Promise.reject(new SearchError('REPORT_TOO_LARGE', 'The report is too large.', 413)); }
  return new Promise((resolveBody, reject) => {
    const chunks = [];
    let bytes = 0, finished = false;
    const timer = setTimeout(() => { if (!finished) { finished = true; req.resume(); reject(new SearchError('REPORT_TIMEOUT', 'Report upload took too long.', 408)); } }, 5000);
    req.on('data', chunk => {
      if (finished) return;
      bytes += chunk.length;
      if (bytes > 20_000) { finished = true; clearTimeout(timer); req.resume(); reject(new SearchError('REPORT_TOO_LARGE', 'The report is too large.', 413)); }
      else chunks.push(chunk);
    });
    req.on('end', () => {
      if (finished) return;
      finished = true; clearTimeout(timer);
      try { resolveBody(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(new SearchError('INVALID_REPORT', 'The report JSON is invalid.')); }
    });
    req.on('error', () => { if (!finished) { finished = true; clearTimeout(timer); reject(new SearchError('INVALID_REPORT', 'The report upload failed.')); } });
  });
}

/** Can be exercised by an HTTP integration test without starting the full platform. */
export function createSearchServer({ report = submitReport, search = searchGateway, status = gatewayStatus, suggest = suggestOwned, overview = searchOverview, rateLimit = withinLimit } = {}) {
  return http.createServer(async (req, res) => {
    // Do not log URLs: searches appear in the query string.

    let url;
    try { url = new URL(req.url ?? '/', 'http://localhost'); } catch {
      return json(res, 400, { code: 'INVALID_URL', message: 'Invalid request.' });
    }
    if (req.method === 'POST' && url.pathname === '/v1/reports') {
      if (!rateLimit(req.socket.remoteAddress ?? 'unknown')) return json(res, 429, { code: 'RATE_LIMIT', message: 'Please wait before submitting another report.' }, { 'Retry-After': '60' });
      if (active >= MAX_CONCURRENT) return json(res, 503, { code: 'BUSY', message: 'Reporting is busy. Please retry.' });
      active += 1;
      try { return json(res, 201, await report(await readReportBody(req))); }
      catch (error) { return error instanceof SearchError ? json(res, error.status, { code: error.code, message: error.message }) : json(res, 503, { code: 'REPORT_UNAVAILABLE', message: 'The report could not be submitted. Please retry.' }); }
      finally { active -= 1; }
    }
    if (req.method !== 'GET') return json(res, 405, { code: 'METHOD_NOT_ALLOWED', message: 'Use GET for search or POST for reports.' }, { Allow: url.pathname === '/v1/reports' ? 'POST' : 'GET' });
    if (url.pathname === '/v1/reports') return json(res, 405, { code: 'METHOD_NOT_ALLOWED', message: 'Submit reports with POST.' }, { Allow: 'POST' });
    if (url.pathname === '/health/live') return json(res, 200, { status: 'ok', service: 'bazaara-search-api', release: 'production-v17' });
    if (url.pathname === '/health/ready' || url.pathname === '/v1/status' || url.pathname === '/v1/capabilities') {
      try { const result = await status(); return json(res, url.pathname === '/health/ready' && !result.ready ? 503 : 200, result); }
      catch { return json(res, 503, { code: 'SEARCH_UNAVAILABLE', message: 'Search status is unavailable.' }); }
    }
    if (!['/v1/search', '/v1/suggest', '/v1/overview'].includes(url.pathname)) return json(res, 404, { code: 'NOT_FOUND', message: 'Not found.' });
    // Bind to loopback by default, and never trust a caller-controlled forwarded-IP header.
    if (!rateLimit(req.socket.remoteAddress ?? 'unknown')) {
      return json(res, 429, { code: 'RATE_LIMIT', message: 'Too many searches. Try again shortly.' }, { 'Retry-After': '60' });
    }
    if (active >= MAX_CONCURRENT) return json(res, 503, { code: 'BUSY', message: 'Search is busy. Please retry.' });
    let params;
    try { params = parseSearch(url, { allowEmpty: url.pathname === '/v1/suggest' }); } catch (error) {
      if (error instanceof SearchError) return json(res, error.status, { code: error.code, message: error.message });
      return json(res, 400, { code: 'INVALID_QUERY', message: 'Invalid search request.' });
    }
    active += 1;
    try {
      let result;
      if (url.pathname === '/v1/suggest') {
        const rawLimit = url.searchParams.get('limit') ?? '6';
        if (!/^(?:[1-9]|10)$/u.test(rawLimit)) throw new SearchError('INVALID_LIMIT', 'Suggestion limit must be between 1 and 10.');
        result = params.incognito || privateQuery(params.q) || !['auto','owned'].includes(params.source) ? { query: params.q, suggestions: [], available: false, reason: 'Indexed suggestions are disabled for private mode, personal intent and selected connected sources.' } : await suggest(params.q, { limit: Number(rawLimit) });
      } else if (url.pathname === '/v1/overview') {
        result = await overview(params, { requestedMode: url.searchParams.get('mode') ?? 'overview' });
      } else result = await search(params);
      const requestId = randomUUID();
      return json(res, 200, { ...result, requestId }, { 'X-Request-Id': requestId });
    } catch (error) {
      if (error instanceof SearchError) return json(res, error.status, { code: error.code, message: error.message });
      // Never expose provider credentials, upstream URLs, stack traces or search text.
      return json(res, 502, { code: 'UPSTREAM_ERROR', message: 'Search could not be completed.' });
    } finally {
      active -= 1;
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const port = Number(process.env.SEARCH_API_PORT ?? 4020);
  const host = process.env.SEARCH_API_HOST ?? '127.0.0.1';
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid SEARCH_API_PORT');
  createSearchServer().listen(port, host, () => {
    console.log(`BAZAARA Search API listening on http://${host}:${port} (no query logging)`);
    console.log('Owned index is primary; external fallback requires an explicit server setting and a provider key.');
  });
}
