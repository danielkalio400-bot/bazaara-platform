import { SearchError, cleanText, safeExternalUrl } from './search.mjs';
import { configuredServiceOrigin, readJsonResponse } from './transport.mjs';

/** Only verified public contracts are connected. Private alpha /items are excluded. */
export function publicSourceConfiguration(options = {}) {
  const enabled = options.enabled ?? process.env.SEARCH_PUBLIC_FEDERATION === 'true';
  return {
    enabled,
    catalogApi: configuredServiceOrigin(options.catalogApi ?? process.env.SEARCH_CATALOG_API_ORIGIN),
    shoppingWeb: configuredServiceOrigin(options.shoppingWeb ?? process.env.SEARCH_SHOPPING_WEB_ORIGIN),
    newsWeb: configuredServiceOrigin(options.newsWeb ?? process.env.SEARCH_NEWS_WEB_ORIGIN),
  };
}

export function federationStatus(options = {}) {
  let config;
  try { config = publicSourceConfiguration(options); } catch { return { enabled: false, configured: false, available: false, code: 'SOURCE_CONFIGURATION', sources: {}, privateServices: 'excluded' }; }
  const catalog = Boolean(config.catalogApi && config.shoppingWeb);
  const news = Boolean(config.newsWeb);
  return {
    enabled: config.enabled,
    configured: catalog || news,
    available: config.enabled && (catalog || news) ? null : false,
    checked: false,
    sources: {
      catalog: { configured: catalog, enabled: config.enabled && catalog, public: true, category: 'shopping', queryStored: null, serviceAccessLogsMayContainQuery: true, endpoint: '/v1/shopping/products' },
      news: { configured: news, enabled: config.enabled && news, public: true, category: 'news', queryTransmitted: false, endpoint: '/api/headlines' },
    },
    privateServices: 'excluded',
    notice: 'Configured public sources are queried only after a submitted search. Personal mail, files, messages and account data are not accessed.',
  };
}

async function publicRequest(target, { fetchImpl = globalThis.fetch, timeoutMs = 6500, maxBytes = 700_000 } = {}) {
  let response;
  try { response = await fetchImpl(target, { method: 'GET', headers: { Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(timeoutMs) }); }
  catch (error) { throw new SearchError(['TimeoutError','AbortError'].includes(error?.name) ? 'PUBLIC_SOURCE_TIMEOUT' : 'PUBLIC_SOURCE_UNAVAILABLE', 'A connected public Bazaara source is unavailable.', 503); }
  if (!response.ok) throw new SearchError(response.status === 429 ? 'PUBLIC_SOURCE_RATE_LIMIT' : 'PUBLIC_SOURCE_UNAVAILABLE', 'A connected public Bazaara source could not complete this request.', response.status === 429 ? 429 : 503);
  return readJsonResponse(response, { maxBytes, code: 'PUBLIC_SOURCE_INVALID_RESPONSE', message: 'A connected public Bazaara source returned an invalid response.' });
}

const privateRecord = item => !item || typeof item !== 'object' || item.private === true || ['private','owner','tenant','internal'].includes(item.visibility) || ['private','owner','tenant','internal'].includes(item.scope);

function refinementsUnsupported(params) {
  return Boolean(params.site || params.filetype || params.after || params.before || params.freshnessDays || params.language && params.language !== 'auto');
}

export async function searchPublicCatalog(params, { config = publicSourceConfiguration(), ...options } = {}) {
  const target = new URL('/v1/shopping/products', config.catalogApi);
  if ([...params.q].length > 120) throw new SearchError('PUBLIC_SOURCE_QUERY_LIMIT', 'The public catalog accepts queries up to 120 characters. Web search still supports this query.', 400);
  for (const [key, value] of Object.entries({ q: params.q, page: params.page, limit: 10, vertical: 'SHOPPING', sort: params.sort === 'date' ? 'newest' : 'featured' })) target.searchParams.set(key, String(value));
  const raw = await publicRequest(target, options);
  if (!Array.isArray(raw.products)) throw new SearchError('PUBLIC_SOURCE_INVALID_RESPONSE', 'The public catalog returned an invalid product list.', 502);
  const retrievedAt = new Date().toISOString();
  const results = raw.products.slice(0, 10).flatMap(item => {
    if (privateRecord(item) || !/^[\p{L}\p{N}][\p{L}\p{N}_-]{0,199}$/u.test(String(item.slug ?? ''))) return [];
    const title = cleanText(item.title, 240); if (!title) return [];
    const url = new URL(`/products/${encodeURIComponent(item.slug)}`, config.shoppingWeb).href;
    const description = cleanText(item.shortDescription, 650);
    const currency = cleanText(item.currency, 3).toUpperCase();
    // Actual current catalog response, with an observation timestamp; checkout rechecks price/stock.
    const offer = Number.isSafeInteger(item.priceMinor) && item.priceMinor >= 0 && Intl.supportedValuesOf('currency').includes(currency) ? { priceMinor: item.priceMinor, currency, merchant: cleanText(item.seller?.name, 160) || null, stock: ['IN_STOCK','OUT_OF_STOCK'].includes(item.stock) ? item.stock : null, observedAt: retrievedAt, live: false, url } : null;
    const minorDigits = offer ? new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits : 2;
    return [{ title, url, displayUrl: new URL(config.shoppingWeb).hostname, description, snippet: description, category: 'shopping', source: 'bazaara-public-catalog', publisher: 'Bazaara Shopping', thumbnail: safeExternalUrl(item.image?.url), publishedAt: null, richMetadata: offer ? { product: { name: title, offers: [{ ...offer, price: String(item.priceMinor / 10 ** minorDigits), availability: offer.stock, source: 'current-public-catalog' }] } } : null, provenance: { kind: 'public-ecosystem', provider: 'Bazaara Shopping public catalog', sourceUrl: url, retrievedAt, visibility: 'public', permission: 'public-endpoint', freshness: 'observed-response', priceNotice: 'Price and availability were observed in the catalog response; confirm them with the merchant at checkout.' } }];
  });
  const total = Number.isSafeInteger(raw.pagination?.total) && raw.pagination.total >= 0 ? raw.pagination.total : null;
  return { results, hasMore: total != null && params.page * 10 < total, sourceStatus: { available: true, public: true, results: results.length, total, queryStored: false }, notices: ['Shopping prices and stock are observed catalog values. Checkout confirms the current amount and availability.'] };
}

export async function searchPublicNews(params, { config = publicSourceConfiguration(), ...options } = {}) {
  // This existing route pulls an allowlisted recent headline window. The search query is filtered locally.
  const raw = await publicRequest(new URL('/api/headlines?category=top', config.newsWeb), options);
  if (!Array.isArray(raw.articles)) throw new SearchError('PUBLIC_SOURCE_INVALID_RESPONSE', 'Bazaara News returned an invalid headline list.', 502);
  const terms = params.q.toLocaleLowerCase().split(/\s+/u).filter(Boolean);
  const seen = new Set();
  const retrievedAt = new Date().toISOString();
  const all = raw.articles.slice(0, 100).flatMap(item => {
    if (privateRecord(item)) return [];
    const url = safeExternalUrl(item.url), title = cleanText(item.title, 240), description = cleanText(item.description, 650);
    if (!url || !title || seen.has(url)) return [];
    const haystack = `${title} ${description}`.toLocaleLowerCase();
    if (!terms.every(term => haystack.includes(term))) return [];
    seen.add(url);
    const publishedAt = typeof item.publishedAt === 'string' && Number.isFinite(Date.parse(item.publishedAt)) ? new Date(item.publishedAt).toISOString() : null;
    return [{ title, url, displayUrl: new URL(url).hostname, description, snippet: description, category: 'news', source: 'bazaara-public-news', publisher: cleanText(item.source, 160) || new URL(url).hostname, thumbnail: safeExternalUrl(item.image), publishedAt, provenance: { kind: 'public-ecosystem', provider: 'Bazaara News publisher feeds', sourceUrl: url, retrievedAt, publishedAt, visibility: 'public', permission: 'public-endpoint', freshness: 'recent-headline-window', attribution: cleanText(item.source, 160) || new URL(url).hostname } }];
  });
  if (params.sort === 'date') all.sort((a,b) => Date.parse(b.publishedAt || '1970-01-01') - Date.parse(a.publishedAt || '1970-01-01'));
  return { results: all.slice((params.page - 1) * 10, params.page * 10), hasMore: params.page * 10 < all.length, sourceStatus: { available: true, public: true, results: all.length, partial: raw.partial === true, coverage: 'recent-100-headlines', queryTransmitted: false }, notices: ['Bazaara News searched its recent publisher-linked headline window. This is not a complete news archive.', ...(raw.partial === true ? ['Some publisher feeds were unavailable.'] : [])] };
}

export async function searchPublicEcosystem(params, { catalog = searchPublicCatalog, news = searchPublicNews, ...options } = {}) {
  let config;
  try { config = publicSourceConfiguration(options); } catch (error) { return { results: [], hasMore: false, available: false, sourceStatus: { configured: false, available: false, code: error.code }, notices: [error.message] }; }
  const disabled = !config.enabled;
  const eligible = ['all','web','shopping','news'].includes(params.category);
  if (disabled || !eligible || refinementsUnsupported(params) || params.safe === 'strict') {
    const reason = disabled ? 'Public Bazaara sources are not enabled on this server.' : !eligible ? 'This category does not have a connected public ecosystem adapter.' : params.safe === 'strict' ? 'The public catalog and news feeds do not declare a verified strict-safety classifier. Use owned or configured licensed results for Strict SafeSearch.' : 'The public catalog/news contracts cannot apply these web refinements; public source results are excluded.';
    return { results: [], hasMore: false, available: false, reason, sourceStatus: { configured: Boolean(config.catalogApi && config.shoppingWeb || config.newsWeb), available: false, enabled: config.enabled, code: disabled ? 'PUBLIC_SOURCES_DISABLED' : 'PUBLIC_SOURCE_REFINEMENT_UNSUPPORTED' }, notices: [reason] };
  }
  const jobs = [];
  if (!params.incognito && ['all','web','shopping'].includes(params.category) && config.catalogApi && config.shoppingWeb) jobs.push(['catalog', () => catalog(params, { ...options, config })]);
  if (['all','web','news'].includes(params.category) && config.newsWeb) jobs.push(['news', () => news(params, { ...options, config })]);
  const settled = await Promise.allSettled(jobs.map(([,run]) => run()));
  const sourceStatus = {}; const results = []; const notices = []; let hasMore = false;
  for (let i = 0; i < settled.length; i++) {
    const outcome = settled[i], name = jobs[i][0];
    if (outcome.status === 'fulfilled') { results.push(...outcome.value.results); sourceStatus[name] = outcome.value.sourceStatus; notices.push(...outcome.value.notices); hasMore ||= outcome.value.hasMore; }
    else { sourceStatus[name] = { configured: true, available: false, code: outcome.reason instanceof SearchError ? outcome.reason.code : 'PUBLIC_SOURCE_UNAVAILABLE' }; notices.push(outcome.reason instanceof SearchError ? outcome.reason.message : 'A connected public Bazaara source is unavailable.'); }
  }
  if (params.incognito && config.catalogApi && config.shoppingWeb && ['all','web','shopping'].includes(params.category)) { sourceStatus.catalog = { configured: true, available: false, code: 'PRIVATE_MODE_SOURCE_EXCLUDED' }; notices.push('The catalog adapter is excluded in private mode because its service access logs may contain query terms.'); }
  if (!jobs.length && !params.incognito) notices.push('Connect the public catalog or recent-headlines service to search Bazaara products and news.');
  const unique = [...new Map(results.map(result => [result.url, result])).values()];
  const catalogReceivesQuery = Boolean(sourceStatus.catalog?.available);
  if (catalogReceivesQuery) notices.push('Your catalog query is sent to the public Shopping API; its configured access-log policy may retain query terms.');
  return { results: unique, hasMore, available: settled.some(outcome => outcome.status === 'fulfilled'), sourceStatus, notices: [...new Set(notices)], privacy: { queryStoredBySearchGateway: false, queryStoredByBazaara: catalogReceivesQuery ? null : false, catalogServiceMayLogQuery: catalogReceivesQuery, privateContent: 'not-accessed', publicCatalogReceivesQuery: catalogReceivesQuery, headlinePublishersReceiveQuery: false } };
}
