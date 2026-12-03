import { SearchError, cleanText, normalizeResults, safeExternalUrl } from './search.mjs';
import { readJsonResponse } from './transport.mjs';

export const OWNED_CATEGORIES = Object.freeze(['all', 'web', 'images', 'videos', 'news', 'shopping', 'books', 'places', 'maps']);
export const OWNED_FILTERS = Object.freeze(['site', 'freshnessDays', 'filetype', 'after', 'before', 'safe', 'sort', 'imageSize', 'imageOrientation', 'imageType']);

export function configuredOrigin(value = process.env.OWNED_SEARCH_API_ORIGIN || 'http://127.0.0.1:4030') {
  try {
    const target = new URL(value);
    if (!['http:', 'https:'].includes(target.protocol) || target.username || target.password || target.search || target.hash) throw new Error();
    return target.origin;
  } catch { throw new SearchError('ENGINE_CONFIGURATION', 'The owned search service URL is invalid.', 503); }
}

/** The origin is controlled by server configuration, never a user's query or URL. */
export async function ownedRequest(path, { params, body, origin, fetchImpl = globalThis.fetch, timeoutMs = 20_000 } = {}) {
  const target = new URL(path, configuredOrigin(origin));
  for (const [key, value] of Object.entries(params ?? {})) if (value != null && value !== '') target.searchParams.set(key, String(value));
  let response;
  try {
    response = await fetchImpl(target, { method: body ? 'POST' : 'GET', headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(timeoutMs), redirect: 'error' });
  } catch (error) {
    const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
    throw new SearchError(timedOut ? 'ENGINE_TIMEOUT' : 'ENGINE_UNAVAILABLE', timedOut ? 'The Bazaara index took too long to respond.' : 'The Bazaara owned index is not available.', timedOut ? 504 : 503);
  }
  if (!response.ok) throw new SearchError(response.status === 429 ? 'ENGINE_RATE_LIMIT' : 'ENGINE_ERROR', 'The Bazaara index could not complete this request.', response.status === 429 ? 429 : 502);
  const payload = await readJsonResponse(response, { maxBytes: 2_000_000, code: 'ENGINE_INVALID_RESPONSE', message: 'The Bazaara index returned an invalid response.' });
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) || payload.error) throw new SearchError('ENGINE_INVALID_RESPONSE', 'The Bazaara index returned an invalid response.', 502);
  return payload;
}

export async function ownedStatus(options = {}) {
  const raw = await ownedRequest('/v1/status', { ...options, timeoutMs: options.timeoutMs ?? 5000 });
  const publicDocuments = Number.isSafeInteger(raw.publicIndexableDocuments) && raw.publicIndexableDocuments >= 0 ? raw.publicIndexableDocuments : null;
  const publicImages = Number.isSafeInteger(raw.publicImages) && raw.publicImages >= 0 ? raw.publicImages : null;
  const coverage = raw.coverage && typeof raw.coverage === 'object' ? raw.coverage : {};
  const languages = Array.isArray(coverage.languages) ? coverage.languages.slice(0, 100).map(item => typeof item === 'string' ? cleanText(item, 40) : { language: cleanText(item?.language, 40), documents: Number.isSafeInteger(item?.documents) && item.documents >= 0 ? item.documents : null }) : [];
  return { available: true, provider: 'Bazaara owned index', source: 'bazaara_index', indexedDocuments: publicDocuments, indexedImages: publicImages, coverage: { publicDocuments, publicImages, importedPublicDocuments: Number.isSafeInteger(coverage.importedPublicDocuments) && coverage.importedPublicDocuments >= 0 ? coverage.importedPublicDocuments : null, languages, latestPublicIndexedAt: cleanText(coverage.latestPublicIndexedAt, 50) || null, globalWebCoverage: false, notice: publicDocuments === 0 ? 'The owned public corpus is empty. Import permitted documents or connect a licensed source.' : 'Only indexed permitted public documents are searchable; this is not an exhaustive web index.' }, ...(('capabilities' in raw) ? { capabilities: raw.capabilities } : {}), independent: true, queryLogging: raw.capabilities?.queryLogging?.enabled ?? raw.queryLogging ?? raw.queryLogsEnabled ?? false, rankingVersion: cleanText(raw.rankingVersion, 100), autoCrawl: raw.autoCrawl === true, semantic: raw.semantic === true };
}

function queryWithFilters(params) {
  let q = params.q;
  for (const key of ['filetype', 'after', 'before']) if (params[key]) q += ` ${key}:${params[key]}`;
  return q;
}
export async function searchOwned(params, options = {}) {
  if (!OWNED_CATEGORIES.includes(params.category)) return emptyVertical(params);
  const path = ['all','web'].includes(params.category) ? '/v1/search' : `/v1/${params.category}`;
  const raw = await ownedRequest(path, { ...options, params: { ...params, language: params.language === 'auto' ? null : params.language, q: queryWithFilters(params), count: params.category === 'images' ? 30 : 10, logQuery: 'false' } });
  if (!Array.isArray(raw.results) && !Array.isArray(raw.web?.results)) throw new SearchError('ENGINE_INVALID_RESPONSE', 'The Bazaara index returned no results array.', 502);
  const normalized = normalizeResults(raw, params.category, { source: 'bazaara_index' });
  const notices = [...(Array.isArray(raw.notices) ? raw.notices : []), ...(Array.isArray(raw.warnings) ? raw.warnings : [])];
  const warnings = notices.map(n => cleanText(typeof n === 'string' ? n : n?.message, 300)).filter(Boolean);
  if (params.country !== 'ALL' && !raw.capabilities?.countryFilter) warnings.push('This index does not currently filter results by country.');
  if (params.language !== 'auto' && !raw.capabilities?.languageFilter && !raw.appliedFilters?.language) warnings.push('Only indexed pages with matching language metadata are eligible.');
  const queryAnalysis = raw.queryUnderstanding ?? raw.queryAnalysis ?? null;
  const rawQuick = Array.isArray(raw.modules) ? raw.modules.find(m => ['calculator','unit','time','conversion'].includes(m.type ?? m.kind)) : raw.modules?.quickAnswer;
  const quickAnswer = rawQuick && typeof rawQuick === 'object' ? { ...rawQuick, type: cleanText(rawQuick.type ?? rawQuick.kind, 40), source: ['bazaara_calculation','iana_time_zone'].includes(rawQuick.source) ? rawQuick.source : 'bazaara_calculation' } : null;
  const relatedQueries = (Array.isArray(raw.relatedQueries) ? raw.relatedQueries : []).map(x => cleanText(typeof x === 'string' ? x : x?.query, 200)).filter(Boolean).slice(0, 8);
  return { query: params.q, category: params.category, page: params.page, safe: params.safe, country: params.country, provider: 'Bazaara owned index', source: 'bazaara_index', ...normalized, didYouMean: cleanText(raw.didYouMean || raw.correctedQuery?.query || (typeof raw.correctedQuery === 'string' ? raw.correctedQuery : ''), 200) || null, correctedQuery: cleanText(raw.didYouMean || raw.correctedQuery?.query || (typeof raw.correctedQuery === 'string' ? raw.correctedQuery : ''), 200) || null, queryAnalysis, relatedQueries, modules: { quickAnswer, contextual: Array.isArray(raw.modules?.contextual) ? raw.modules.contextual : [] }, notices: [...new Set(warnings)], safetyCoverage: raw.safetyCoverage ?? null, appliedFilters: raw.appliedFilters ?? null, capabilities: raw.capabilities ?? baseCapabilities(), sourceStatus: { owned: { available: true }, fallbackUsed: false }, privacy: { proxy: true, queryStoredByBazaara: false, providerReceivesQuery: false, notice: 'Search uses the Bazaara public index. Private content is excluded and per-query logging is disabled.' } };
}
export function baseCapabilities() {
  return { categories: OWNED_CATEGORIES, unavailableCategories: [], sources: ['auto','owned','external','ecosystem','personal'], filters: OWNED_FILTERS, countryFilter: false, languageFilter: true, imageType: ['jpg','png','webp','gif'], imageClassification: false, privateSearch: false, livePrices: false, weather: false, aiGeneration: Boolean(process.env.NOVA_SEARCH_GENERATION_URL && process.env.NOVA_SEARCH_MODEL || process.env.SEARCH_NOVA_SHARED === 'true' && process.env.SEARCH_WORKLOAD_SECRET && process.env.ECOSYSTEM_API_ORIGIN), overviewModes: ['quick','overview'] };
}
export function emptyVertical(params) {
  return { query: params.q, category: params.category, page: params.page, safe: params.safe, country: params.country, provider: 'Bazaara owned index', source: 'bazaara_index', results: [], total: 0, hasMore: false, available: false, reason: 'Places and Maps require a connected geospatial index. No locations or directions have been generated.', notices: ['Places and Maps are not connected to a geospatial data source yet.'], modules: { quickAnswer: null }, relatedQueries: [], capabilities: baseCapabilities(), sourceStatus: { owned: { available: null, checked: false }, fallbackUsed: false }, privacy: { providerReceivesQuery: false, queryStoredByBazaara: false } };
}

export async function suggestOwned(q, { limit = 6, ...options } = {}) {
  if (!q) return { query: q, suggestions: [], available: true };
  const raw = await ownedRequest('/v1/suggest', { ...options, params: { q, limit: Math.max(1, Math.min(10, limit)) }, timeoutMs: 2500 });
  if (!Array.isArray(raw.suggestions)) throw new SearchError('ENGINE_INVALID_RESPONSE', 'Invalid suggestion response.', 502);
  const seen = new Set();
  const suggestions = raw.suggestions.map(s => cleanText(typeof s === 'string' ? s : s?.value ?? s?.query, 200)).filter(x => x && !seen.has(x) && seen.add(x)).slice(0, limit).map(query => ({ query, label: query, source: 'index' }));
  return { query: q, suggestions, available: true };
}
export async function retrieveOwned(params, options = {}) {
  const raw = await ownedRequest('/v1/nova/retrieve', { ...options, body: { ...params, language: params.language === 'auto' ? null : params.language, query: queryWithFilters(params), topK: 6, maxChars: 1800, logQuery: false } });
  if (!Array.isArray(raw.evidence)) throw new SearchError('ENGINE_INVALID_RESPONSE', 'Invalid retrieval response.', 502);
  return raw.evidence.slice(0, 6).flatMap(e => {
    if (e?.private === true || ['private','owner','tenant','internal'].includes(e?.visibility) || ['private','owner','tenant','internal'].includes(e?.scope) || /private|user[_-]?content|tenant/iu.test(String(e?.source ?? ''))) return [];
    const url = safeExternalUrl(e?.url);
    const passage = cleanText(e?.supportingPassage ?? e?.content ?? e?.snippet, 1800);
    if (!url || !passage) return [];
    return [{ url, title: cleanText(e.title, 240) || new URL(url).hostname, publisher: new URL(url).hostname.replace(/^www\./u, ''), passage, source: 'bazaara_index', retrievedAt: new Date().toISOString(), publishedAt: cleanText(e.publishedAt, 50) || null }];
  });
}
