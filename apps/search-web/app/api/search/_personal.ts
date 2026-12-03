import type { NextRequest } from 'next/server';
import { searchJson } from './_gateway';

const privateHeaders = { 'Cache-Control': 'no-store, private', 'Vary': 'Cookie', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow' };
const categories = ['all', 'web', 'news', 'videos', 'shopping', 'books', 'places', 'maps'] as const;
const fields = new Set(['q', 'source', 'category', 'page', 'safe', 'country', 'site', 'freshnessDays', 'freshness', 'language', 'sort', 'filetype', 'after', 'before', 'incognito']);
type Environment = Record<string, string | undefined>;
type PersonalOptions = { environment?: Environment; fetchImpl?: typeof fetch };
class PersonalError extends Error {
  constructor(readonly code: string, message: string, readonly status: number) { super(message); }
}
function fail(condition: unknown, code: string, message: string, status = 400): asserts condition {
  if (!condition) throw new PersonalError(code, message, status);
}
function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}
/** Next may canonicalize request.url's hostname. Match the actual Host, never forwarded-host. */
function sameOriginRequest(request: NextRequest): boolean {
  if (request.headers.get('sec-fetch-site') === 'cross-site') return false;
  const supplied = request.headers.get('origin');
  if (!supplied) return false;
  try {
    const origin = new URL(supplied), requestUrl = new URL(request.url), host = request.headers.get('host');
    if (supplied !== origin.origin || !['http:', 'https:'].includes(requestUrl.protocol)) return false;
    if (!host) return supplied === requestUrl.origin;
    // Host is an authority only: reject path/userinfo delimiters, whitespace and multiple values.
    if (!host || /[\s,\/\\?#@]/u.test(host)) return false;
    const actual = new URL(`${requestUrl.protocol}//${host}`);
    return supplied === actual.origin && actual.pathname === '/' && !actual.username && !actual.password;
  } catch { return false; }
}
function configuredOrigin(value: string): string {
  let url: URL;
  try { url = new URL(value); } catch { throw new PersonalError('PRIVATE_SEARCH_CONFIGURATION', 'The personal Search service configuration is invalid.', 503); }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  fail((url.protocol === 'https:' || local && url.protocol === 'http:') && !url.username && !url.password && !url.search && !url.hash && url.pathname === '/',
    'PRIVATE_SEARCH_CONFIGURATION', 'Personal Search requires a fixed HTTPS service origin, or local HTTP for development.', 503);
  return url.origin;
}
function configuration(environment: Environment) {
  const cookieName = environment.BAZID_COOKIE_NAME ?? 'bazid_session';
  fail(/^[!#$%&'*+\-.^_`|~0-9A-Za-z]{1,100}$/u.test(cookieName), 'PRIVATE_SEARCH_CONFIGURATION', 'The configured BazID session cookie name is invalid.', 503);
  const key = environment.BAZAARA_PRIVATE_SEARCH_KEY ?? '';
  fail(/^[\x21-\x7E]{32,1024}$/u.test(key), 'PRIVATE_SEARCH_NOT_CONFIGURED', 'Personal Search needs an operator-configured private index key and authorized indexed records.', 503);
  return { cookieName, key, bazidOrigin: configuredOrigin(environment.BAZID_API_ORIGIN ?? 'http://127.0.0.1:4000'),
    engineOrigin: configuredOrigin(environment.BAZAARA_SEARCH_ENGINE_ORIGIN ?? 'http://127.0.0.1:4030') };
}
/** Configuration only: this does not assert that BazID, the index or product connectors are healthy. */
export function personalSearchConfigurationStatus(environment: Environment = process.env) {
  let configured = false;
  try { configuration(environment); configured = true; } catch { /* Fail closed without exposing configuration values. */ }
  return { configured, categories: [...categories], boundary: 'private', provider: 'Your private index',
    requirements: ['current BazID session', 'matching server-only private index key', 'deliberately indexed owner-scoped records'],
    scope: 'signed-in-personal-owner-only', workspaceSearch: false, allProductsConnected: false };
}
function selectedCookie(request: NextRequest, name: string): string {
  const header = request.headers.get('cookie') ?? '';
  fail(header.length <= 16384, 'BAZID_SIGN_IN_REQUIRED', 'Sign in with BazID to search your indexed personal records.', 401);
  const values = header.split(';').map(part => part.trim()).filter(part => part.slice(0, part.indexOf('=')) === name);
  fail(values.length === 1, 'BAZID_SIGN_IN_REQUIRED', 'A single current BazID session is required for personal Search.', 401);
  const value = values[0]!.slice(name.length + 1);
  fail(/^[\x21\x23-\x2B\x2D-\x3A\x3C-\x5B\x5D-\x7E]{1,1024}$/u.test(value), 'BAZID_SIGN_IN_REQUIRED', 'The BazID session cookie is invalid. Sign in again.', 401);
  return `${name}=${value}`;
}
async function boundedText(body: ReadableStream<Uint8Array> | null, maximum: number, signal: AbortSignal): Promise<string> {
  fail(body, 'PRIVATE_SEARCH_INVALID_RESPONSE', 'The service returned an empty response.', 502);
  const reader = body.getReader(), chunks: Uint8Array[] = []; let length = 0;
  let abort: () => void = () => {};
  const interrupted = new Promise<never>((_resolve, reject) => {
    abort = () => { void reader.cancel().catch(() => {}); reject(signal.reason instanceof Error ? signal.reason : new Error('Request aborted')); };
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
  });
  try {
    while (true) {
      const { done, value } = await Promise.race([reader.read(), interrupted]);
      if (signal.aborted) throw signal.reason;
      if (done) break;
      length += value.byteLength;
      if (length > maximum) { await reader.cancel(); throw new PersonalError('PRIVATE_SEARCH_INVALID_RESPONSE', 'The service response exceeded its byte limit.', 502); }
      chunks.push(value);
    }
    const bytes = new Uint8Array(length); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch { throw new PersonalError('PRIVATE_SEARCH_INVALID_RESPONSE', 'The service returned invalid text encoding.', 502); }
  } finally { signal.removeEventListener('abort', abort); reader.releaseLock(); }
}
async function boundedJson(response: Response, maximum: number, signal: AbortSignal): Promise<Record<string, unknown>> {
  fail(response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() === 'application/json', 'PRIVATE_SEARCH_INVALID_RESPONSE', 'The service returned an invalid content type.', 502);
  if (Number(response.headers.get('content-length') ?? 0) > maximum) { await response.body?.cancel(); throw new PersonalError('PRIVATE_SEARCH_INVALID_RESPONSE', 'The service response exceeded its byte limit.', 502); }
  const text = await boundedText(response.body, maximum, signal);
  let parsed: unknown; try { parsed = JSON.parse(text); } catch { throw new PersonalError('PRIVATE_SEARCH_INVALID_RESPONSE', 'The service returned invalid JSON.', 502); }
  const value = record(parsed); fail(value, 'PRIVATE_SEARCH_INVALID_RESPONSE', 'The service returned an invalid response.', 502);
  return value;
}
function validateParameters(input: Record<string, unknown>): URLSearchParams {
  fail(Object.keys(input).every(key => fields.has(key)), 'INVALID_PERSONAL_PARAMETER', 'Personal Search does not accept owner, tenant, workspace, identity or unsupported parameters.');
  fail(Object.values(input).every(value => typeof value === 'string'), 'INVALID_PERSONAL_PARAMETER', 'Search parameters must be strings.');
  fail(input.source === 'personal', 'INVALID_PERSONAL_PARAMETER', 'This private endpoint requires the personal source.');
  fail(typeof input.q === 'string' && input.q.trim().length > 0 && input.q.length <= 512, 'INVALID_QUERY', 'Enter a personal Search query of at most 512 characters.');
  const category = input.category ?? 'web';
  fail(categories.includes(category as typeof categories[number]), 'PRIVATE_CATEGORY_UNAVAILABLE', 'Personal Search currently supports indexed records. Private image search is not connected.');
  fail(input.page === undefined || /^(?:[1-9]|[1-9]\d|100)$/u.test(String(input.page)), 'INVALID_PAGE', 'Choose a page between 1 and 100.');
  fail(input.safe === undefined || ['off', 'moderate', 'strict'].includes(String(input.safe)), 'INVALID_SAFE_SEARCH', 'Choose a supported SafeSearch setting.');
  fail(input.country === undefined || /^(?:[A-Z]{2}|ALL)$/u.test(String(input.country)), 'INVALID_COUNTRY', 'Choose a supported country code.');
  fail(input.language === undefined || input.language === 'auto' || /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8}){0,3}$/u.test(String(input.language)), 'INVALID_LANGUAGE', 'Choose a valid language code.');
  fail(input.site === undefined || /^[A-Za-z0-9.-]{1,253}$/u.test(String(input.site)), 'INVALID_SITE', 'Use a hostname for the site filter.');
  fail(input.filetype === undefined || /^[A-Za-z0-9]{1,12}$/u.test(String(input.filetype)), 'INVALID_FILETYPE', 'Use a file extension for the file-type filter.');
  fail(input.sort === undefined || ['relevance', 'date'].includes(String(input.sort)), 'INVALID_SORT', 'Choose relevance or date sorting.');
  for (const name of ['freshnessDays', 'freshness']) fail(input[name] === undefined || /^(?:[1-9]\d{0,3})$/u.test(String(input[name])) && Number(input[name]) <= 3650, 'INVALID_FRESHNESS', 'Choose a freshness limit between 1 and 3650 days.');
  for (const name of ['after', 'before']) if (input[name] !== undefined) {
    const date = String(input[name]); fail(/^\d{4}-\d{2}-\d{2}$/u.test(date) && Number.isFinite(Date.parse(`${date}T00:00:00Z`)) && new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date, 'INVALID_DATE', 'Use a valid calendar date.');
  }
  fail(input.incognito === undefined || ['1', '0', 'true', 'false'].includes(String(input.incognito)), 'INVALID_PERSONAL_PARAMETER', 'Use a supported private-mode value.');
  return new URLSearchParams(Object.fromEntries(Object.entries(input).map(([key, value]) => [key, String(value)])));
}
/** Private queries stay in a bounded POST body so Next access URLs do not contain their text. */
export async function parsePersonalBody(request: NextRequest): Promise<URLSearchParams> {
  fail(request.method === 'POST', 'PERSONAL_SEARCH_POST_REQUIRED', 'Submit personal Search with POST; private query text must not appear in request URLs.', 405);
  const url = new URL(request.url);
  fail(!url.search, 'INVALID_PERSONAL_PARAMETER', 'Personal Search accepts its parameters in the POST body only.');
  fail(sameOriginRequest(request), 'CROSS_SITE_REJECTED', 'Personal Search must be requested from this Bazaara Search page.', 403);
  fail(request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() === 'application/json', 'JSON_REQUIRED', 'Submit personal Search as JSON.', 415);
  fail(Number(request.headers.get('content-length') ?? 0) <= 8192, 'PERSONAL_REQUEST_TOO_LARGE', 'Personal Search request exceeds 8 KB.', 413);
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(3000)]);
  let text: string;
  try { text = await boundedText(request.body, 8192, signal); }
  catch (error) {
    if (error instanceof PersonalError && error.code === 'PRIVATE_SEARCH_INVALID_RESPONSE') throw new PersonalError(error.message.includes('byte limit') ? 'PERSONAL_REQUEST_TOO_LARGE' : 'INVALID_JSON', error.message.includes('byte limit') ? 'Personal Search request exceeds 8 KB.' : 'Submit valid UTF-8 personal Search JSON.', error.message.includes('byte limit') ? 413 : 400);
    throw error;
  }
  let input: unknown; try { input = JSON.parse(text); } catch { throw new PersonalError('INVALID_JSON', 'The personal Search JSON is invalid.', 400); }
  const value = record(input); fail(value, 'INVALID_JSON', 'Use a JSON object for personal Search.');
  return validateParameters(value);
}
const clean = (value: unknown, maximum: number): string => typeof value === 'string' ? value.replace(/[\u0000-\u001F\u007F]/gu, ' ').trim().slice(0, maximum) : '';
function safeRecordUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 4096) return null;
  try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : null; } catch { return null; }
}
function date(value: unknown): string | null { return typeof value === 'string' && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null; }
function normalizePrivate(raw: Record<string, unknown>, params: URLSearchParams, ownerId: string, tenantId: string) {
  fail(raw.scope === 'private' && raw.source === 'bazaara_index' && !raw.error && !raw.code, 'PRIVATE_SEARCH_INVALID_RESPONSE', 'The private index did not prove a private response boundary.', 502);
  // If a newer index supplies namespace proof, require it to match the verified BazID context.
  const context = record(raw.privateContext);
  if (context) fail(context.ownerId === ownerId && context.tenantId === tenantId, 'PRIVATE_SEARCH_INVALID_RESPONSE', 'The private index returned a different authorization context.', 502);
  fail(Array.isArray(raw.results) && raw.results.length <= 100, 'PRIVATE_SEARCH_INVALID_RESPONSE', 'The private index returned an invalid result list.', 502);
  const retrievedAt = date(raw.retrievedAt) ?? new Date().toISOString();
  const results = raw.results.map(item => {
    const value = record(item); fail(value && value.scope === 'private', 'PRIVATE_SEARCH_INVALID_RESPONSE', 'The private response contained an unscoped or public record.', 502);
    if (value.ownerId !== undefined) fail(value.ownerId === ownerId, 'PRIVATE_SEARCH_INVALID_RESPONSE', 'The private index returned another owner record.', 502);
    if (value.tenantId !== undefined) fail(value.tenantId === tenantId, 'PRIVATE_SEARCH_INVALID_RESPONSE', 'The private index returned another tenant record.', 502);
    const url = safeRecordUrl(value.url); fail(url, 'PRIVATE_SEARCH_INVALID_RESPONSE', 'The private index returned an unsafe record link.', 502);
    const title = clean(value.title, 240) || new URL(url).hostname;
    return { title, url, displayUrl: new URL(url).hostname, publisher: clean(value.publisher, 160) || new URL(url).hostname,
      description: clean(value.description, 650) || clean(value.snippet, 650), snippet: clean(value.snippet, 650) || clean(value.description, 650),
      thumbnail: null, source: 'bazaara_private_index', scope: 'private', category: params.get('category') ?? 'web',
      publishedAt: date(value.publishedAt), language: clean(value.language, 40) || null,
      safety: clean(value.safety, 40) || 'unknown', safetyClassified: value.safetyClassified === true,
      provenance: { kind: 'owned-private-index', provider: 'Your private index', sourceUrl: url, visibility: 'private', retrievedAt,
        crawledAt: date(value.crawledAt), publishedAt: date(value.publishedAt), authorization: 'verified-BazID-personal-owner' } };
  });
  fail(Number.isSafeInteger(raw.total) && Number(raw.total) >= results.length && Number.isInteger(raw.page) && Number.isInteger(raw.count)
    && Number(raw.page) >= 1 && Number(raw.page) <= 100 && Number(raw.count) >= 1 && Number(raw.count) <= 50, 'PRIVATE_SEARCH_INVALID_RESPONSE', 'The private index returned invalid pagination.', 502);
  const page = Number(params.get('page') ?? 1); fail(Number(raw.page) === page, 'PRIVATE_SEARCH_INVALID_RESPONSE', 'The private index returned an unexpected page.', 502);
  return { query: params.get('q'), category: params.get('category') ?? 'web', page, safe: params.get('safe') ?? 'moderate', country: params.get('country') ?? 'ALL',
    provider: 'Your private index', source: 'bazaara_private_index', available: true, results, total: raw.total, hasMore: page * Number(raw.count) < Number(raw.total),
    totalRelation: raw.totalRelation === 'gte' ? 'gte' : 'eq', modules: { quickAnswer: null }, quickAnswer: null, relatedQueries: [], correctedQuery: null,
    notices: ['Only records deliberately indexed for your current BazID are included. Mail, Cloud and workspace products require their own permission-checked connectors.', 'Personal Search disables public suggestions, generated overviews, public fallback, third-party image previews and query logging.',
      ...(params.get('country') && params.get('country') !== 'ALL' ? ['The personal index has no verified country filter; country did not restrict these records.'] : []),
      ...((params.get('safe') ?? 'moderate') === 'moderate' && results.some(value => !value.safetyClassified) ? ['Some indexed personal records have not been safety classified; Moderate SafeSearch cannot guarantee their content.'] : [])],
    capabilities: { categories: [...categories], privateSearch: true, privateImages: false, workspaceSearch: false, aiGeneration: false, externalFallback: false, countryFilter: false, languageFilter: true },
    sourceStatus: { personal: { available: true, boundary: 'private', authorization: 'verified-BazID-personal-owner' }, fallbackUsed: false },
    privacy: { queryStoredByBazaara: false, providerReceivesQuery: false, notice: 'Your personal query is matched only against your authorized private index. It is not sent to public Search or a model provider.' } };
}

export async function personalSearch(request: NextRequest, params: URLSearchParams, options: PersonalOptions = {}) {
  fail(request.method === 'POST' && sameOriginRequest(request), 'CROSS_SITE_REJECTED', 'Personal Search requires a same-origin POST request.', 403);
  fail(!new URL(request.url).search, 'INVALID_PERSONAL_PARAMETER', 'Personal Search accepts its parameters in the POST body only.');
  fail(new Set(params.keys()).size === [...params.keys()].length, 'INVALID_PERSONAL_PARAMETER', 'Duplicate personal Search parameters are not supported.');
  params = validateParameters(Object.fromEntries(params));
  const environment = options.environment ?? process.env, fetchImpl = options.fetchImpl ?? fetch;
  const cookieName = environment.BAZID_COOKIE_NAME ?? 'bazid_session';
  // Authentication failure takes precedence when no session is present; no upstream is contacted.
  fail(/^[!#$%&'*+\-.^_`|~0-9A-Za-z]{1,100}$/u.test(cookieName), 'PRIVATE_SEARCH_CONFIGURATION', 'The configured BazID cookie name is invalid.', 503);
  const cookie = selectedCookie(request, cookieName), config = configuration(environment);
  const authSignal = AbortSignal.any([request.signal, AbortSignal.timeout(3500)]);
  let verified: Response;
  try { verified = await fetchImpl(new URL('/v1/bazid/me', config.bazidOrigin), { method: 'GET', cache: 'no-store', redirect: 'error', headers: { Accept: 'application/json', Cookie: cookie }, signal: authSignal }); }
  catch { if (authSignal.aborted) throw new PersonalError('PERSONAL_SEARCH_TIMEOUT', 'Identity verification was interrupted or timed out.', 504); throw new PersonalError('BAZID_UNAVAILABLE', 'BazID must be available to authorize personal Search.', 503); }
  if (verified.status === 401 || verified.status === 403) { await verified.body?.cancel(); throw new PersonalError('BAZID_SIGN_IN_REQUIRED', 'Your BazID session is not current. Sign in again to search personal records.', 401); }
  fail(verified.status === 200, 'BAZID_UNAVAILABLE', 'BazID could not authorize this personal Search request.', 503);
  const me = await boundedJson(verified, 32768, authSignal), user = record(me.user);
  fail(user && typeof user.id === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u.test(user.id), 'BAZID_INVALID_RESPONSE', 'BazID returned an invalid authorization context.', 502);
  const ownerId = user.id, tenantId = `personal:${ownerId}`;
  const target = new URL('/v1/private/search', config.engineOrigin);
  for (const [key, value] of params) if (!['source', 'incognito'].includes(key) && !(key === 'language' && value === 'auto')) target.searchParams.set(key, value);
  target.searchParams.set('incognito', '1'); target.searchParams.set('logQuery', 'false'); target.searchParams.set('count', '10');
  const engineSignal = AbortSignal.any([request.signal, AbortSignal.timeout(6500)]);
  let response: Response;
  try { response = await fetchImpl(target, { method: 'GET', cache: 'no-store', redirect: 'error', headers: { Accept: 'application/json', Authorization: `Bearer ${config.key}`, 'x-bazaara-owner-id': ownerId, 'x-bazaara-tenant-id': tenantId }, signal: engineSignal }); }
  catch { if (engineSignal.aborted) throw new PersonalError('PERSONAL_SEARCH_TIMEOUT', 'Personal Search was interrupted or timed out.', 504); throw new PersonalError('PRIVATE_INDEX_UNAVAILABLE', 'Your private index is unavailable. Public Search will not be used as a fallback.', 503); }
  if (response.status === 401 || response.status === 403) { await response.body?.cancel(); throw new PersonalError('PRIVATE_SEARCH_CONFIGURATION', 'The private index key or trusted connector configuration needs operator review.', 503); }
  fail(response.status === 200, response.status === 429 ? 'PERSONAL_SEARCH_RATE_LIMIT' : 'PRIVATE_INDEX_UNAVAILABLE', 'The private index could not complete this query. Public Search was not contacted.', response.status === 429 ? 429 : 503);
  return normalizePrivate(await boundedJson(response, 500000, engineSignal), params, ownerId, tenantId);
}
/** The only route-facing helper: validates POST/origin/body before current-session authorization. */
let activePersonalRequests = 0;
export async function proxyPersonalSearch(request: NextRequest, options: PersonalOptions = {}) {
  if (activePersonalRequests >= 12) return searchJson({ code: 'PERSONAL_SEARCH_BUSY', message: 'Personal Search is busy. Please retry.' }, { status: 503, headers: privateHeaders });
  activePersonalRequests++;
  try {
    const params = await parsePersonalBody(request);
    return searchJson(await personalSearch(request, params, options), { status: 200, headers: privateHeaders });
  } catch (error) {
    const aborted = request.signal.aborted || error instanceof Error && ['AbortError', 'TimeoutError'].includes(error.name);
    return searchJson({ code: error instanceof PersonalError ? error.code : aborted ? 'PERSONAL_SEARCH_TIMEOUT' : 'PRIVATE_INDEX_UNAVAILABLE',
      message: error instanceof PersonalError ? error.message : aborted ? 'Personal Search was interrupted or timed out.' : 'Personal Search could not be completed. Public Search was not contacted.' },
      { status: error instanceof PersonalError ? error.status : aborted ? 504 : 503, headers: { ...privateHeaders, ...(error instanceof PersonalError && error.status === 405 ? { Allow: 'POST' } : {}) } });
  } finally { activePersonalRequests--; }
}
