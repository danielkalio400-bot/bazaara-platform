/** Public input validation and provider-neutral result mapping. No network dependencies. */
import { isIP } from 'node:net';

export class SearchError extends Error {
  constructor(code, message, status = 400) { super(message); this.name = 'SearchError'; this.code = code; this.status = status; }
}
export const SEARCH_CATEGORIES = Object.freeze(['all', 'web', 'images', 'videos', 'news', 'shopping', 'places', 'maps', 'books']);
export const SEARCH_SOURCES = Object.freeze(['auto', 'owned', 'external', 'ecosystem', 'personal']);
const validSafety = new Set(['off', 'moderate', 'strict']);
const validCountries = new Set('ALL AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' '));

export function parseSearch(url, { allowEmpty = false } = {}) {
  const params = url.searchParams;
  for (const name of ['q', 'category', 'source', 'page', 'safe', 'country', 'site', 'freshnessDays', 'freshness', 'time', 'language', 'mode', 'sort', 'filetype', 'after', 'before', 'imageSize', 'imageOrientation', 'imageType', 'incognito']) {
    if (params.getAll(name).length > 1) throw new SearchError('INVALID_QUERY', `Duplicate ${name} parameter.`);
  }
  const q = (params.get('q') ?? '').normalize('NFKC').trim().replace(/\s+/gu, ' ');
  if ((!q && !allowEmpty) || [...q].length > 200 || /[\u0000-\u001f\u007f]/u.test(q)) throw new SearchError('INVALID_QUERY', 'Search terms must be 1–200 characters without control characters.');
  const category = params.get('category') ?? 'web';
  const source = params.get('source') ?? 'auto';
  if (!SEARCH_SOURCES.includes(source)) throw new SearchError('INVALID_SOURCE', 'Choose Auto, Owned index, Licensed web provider, Public Bazaara sources or Personal content.');
  if (!SEARCH_CATEGORIES.includes(category)) throw new SearchError('INVALID_CATEGORY', 'Choose All, Web, Images, Videos, News, Shopping, Places, Maps or Books.');
  const rawPage = params.get('page') ?? '1';
  if (!/^(?:[1-9]|10)$/u.test(rawPage)) throw new SearchError('INVALID_PAGE', 'Page must be between 1 and 10.');
  const page = Number(rawPage);
  if (category === 'images' && page !== 1) throw new SearchError('UNSUPPORTED_PAGE', 'Image search does not support pagination.');
  const safe = params.get('safe') ?? 'moderate';
  if (!validSafety.has(safe)) throw new SearchError('INVALID_SAFESEARCH', 'Invalid SafeSearch setting.');
  const country = (params.get('country') ?? 'ALL').toUpperCase();
  if (!validCountries.has(country)) throw new SearchError('INVALID_COUNTRY', 'Unsupported search region.');
  const site = (params.get('site') ?? '').trim().toLowerCase();
  if (site && (!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/u.test(site) || site.length > 253)) throw new SearchError('INVALID_SITE', 'Enter a public domain for the site filter.');
  const time = params.get('time') ?? 'any';
  const days = { any: null, hour: 1 / 24, day: 1, week: 7, month: 30, year: 365 };
  if (!(time in days)) throw new SearchError('INVALID_TIME', 'Choose any time, hour, day, week, month or year.');
  const rawFreshness = params.get('freshnessDays') ?? params.get('freshness');
  let freshnessDays = days[time];
  if (rawFreshness != null) {
    if (!/^\d+(?:\.\d+)?$/u.test(rawFreshness) || Number(rawFreshness) <= 0 || Number(rawFreshness) > 3650) throw new SearchError('INVALID_TIME', 'Freshness must be between 0 and 3650 days.');
    freshnessDays = Number(rawFreshness);
  }
  const language = (params.get('language') ?? 'auto').toLowerCase();
  if (!/^(?:auto|[a-z]{2,3}(?:-[a-z0-9]{2,8})?)$/u.test(language)) throw new SearchError('INVALID_LANGUAGE', 'Invalid language code.');
  const sort = params.get('sort') ?? 'relevance';
  if (!['relevance', 'date'].includes(sort)) throw new SearchError('INVALID_SORT', 'Choose relevance or date.');
  const filters = { sort };
  const filetype = (params.get('filetype') ?? '').toLowerCase();
  if (filetype && !/^[a-z0-9]{1,10}$/u.test(filetype)) throw new SearchError('INVALID_FILETYPE', 'Invalid file extension.');
  if (filetype) filters.filetype = filetype;
  for (const key of ['after', 'before']) {
    const value = params.get(key);
    if (value && (!/^\d{4}-\d{2}-\d{2}$/u.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value)) throw new SearchError('INVALID_DATE', 'Enter dates as YYYY-MM-DD.');
    if (value) filters[key] = value;
  }
  if (filters.after && filters.before && filters.after > filters.before) throw new SearchError('INVALID_DATE', 'The start date must be before the end date.');
  for (const [key, allowed] of Object.entries({imageSize: ['any','small','medium','large'], imageOrientation: ['any','square','landscape','portrait'], imageType: ['any','jpg','png','webp','gif','photo','clipart','transparent']})) {
    const value = params.get(key);
    if (value && !allowed.includes(value)) throw new SearchError('INVALID_IMAGE_FILTER', 'Invalid image filter.');
    if (value && value !== 'any') filters[key] = value;
  }
  const rawIncognito = params.get('incognito') ?? 'false';
  if (!['true','false','1','0'].includes(rawIncognito)) throw new SearchError('INVALID_PRIVACY', 'Invalid incognito setting.');
  return { q, category, source, page, safe, country, incognito: ['true','1'].includes(rawIncognito), ...(site ? { site } : {}), ...(freshnessDays ? { freshnessDays } : {}), time, language, ...filters };
}

export function cleanText(value, max = 800) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/gu, ' ').replace(/\s+/gu, ' ').trim().slice(0, max);
}

export function safeExternalUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const target = new URL(value);
    if (!['https:', 'http:'].includes(target.protocol) || target.username || target.password) return null;
    // A trailing DNS dot is the same host, not a way to bypass local-host checks.
    target.hostname = target.hostname.replace(/\.$/u, '');
    const host = target.hostname.toLowerCase().replace(/^\[|\]$/gu, '');
    if (!host.includes('.') && !isIP(host)) return null;
    if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return null;
    if (isIP(host) === 4) {
      const [a, b, c] = host.split('.').map(Number);
      if (a === 0 || a === 10 || a === 127 || a >= 224 ||
          a === 100 && b >= 64 && b <= 127 || a === 169 && b === 254 ||
          a === 172 && b >= 16 && b <= 31 || a === 192 && (b === 0 || b === 168) ||
          a === 198 && [18, 19, 51].includes(b) || a === 203 && b === 0 && c === 113) return null;
    }
    if (isIP(host) === 6 && /^(?:::|::1$|f[cd]|fe[89ab]|ff|::ffff:|2001:db8:)/iu.test(host)) return null;
    return target.href;
  } catch { return null; }
}

/** Only source-declared rich metadata is exposed; offers are snapshots, never live prices. */
export function normalizeStructuredData(item, sourceUrl) {
  const nodes = Array.isArray(item.structuredData) ? item.structuredData.slice(0, 20) : [];
  const byType = name => nodes.find(n => n && typeof n === 'object' && [n['@type']].flat().some(t => typeof t === 'string' && t.toLowerCase() === name));
  const rich = {};
  const product = byType('product');
  if (product) {
    const rawOffers = product.offers ? [product.offers].flat().slice(0, 8) : [];
    const offers = rawOffers.flatMap(offer => {
      if (!offer || typeof offer !== 'object') return [];
      const price = String(offer.price ?? '');
      const currency = cleanText(offer.priceCurrency, 3).toUpperCase();
      if (!/^\d+(?:\.\d+)?$/u.test(price) || !Number.isFinite(Number(price)) || !/^[A-Z]{3}$/u.test(currency)) return [];
      return [{ price, currency, availability: cleanText(offer.availability, 160) || null, merchant: cleanText(typeof offer.seller === 'string' ? offer.seller : offer.seller?.name, 160) || null, url: safeExternalUrl(offer.url) || sourceUrl, observedAt: cleanText(item.crawledAt ?? item.fetchedAt, 50) || null, live: false }];
    });
    const ratingValue = Number(product.aggregateRating?.ratingValue);
    const ratingCount = Number(product.aggregateRating?.ratingCount ?? product.aggregateRating?.reviewCount);
    rich.product = { name: cleanText(product.name, 240), offers, ...(Number.isFinite(ratingValue) && ratingValue >= 0 && ratingValue <= 5 && Number.isInteger(ratingCount) && ratingCount > 0 ? { declaredRating: { value: ratingValue, count: ratingCount, source: 'publisher-declared' } } : {}) };
  }
  const video = byType('videoobject');
  if (video) rich.video = { duration: cleanText(video.duration, 50) || null, uploadDate: cleanText(video.uploadDate, 50) || null, contentUrl: safeExternalUrl(video.contentUrl), thumbnail: safeExternalUrl(Array.isArray(video.thumbnailUrl) ? video.thumbnailUrl[0] : video.thumbnailUrl) };
  const book = byType('book');
  if (book) rich.book = { name: cleanText(book.name, 240), isbn: cleanText(book.isbn, 50) || null, author: cleanText(typeof book.author === 'string' ? book.author : book.author?.name, 160) || null };
  return Object.keys(rich).length ? rich : null;
}

/** @param {unknown} raw @param {string} category */
export function normalizeResults(raw, category, { source = 'brave', retrievedAt = new Date().toISOString() } = {}) {
  const response = raw && typeof raw === 'object' ? raw : {};
  const container = response[category];
  const entries = Array.isArray(container?.results) ? container.results : Array.isArray(response.results) ? response.results : [];
  const normalized = entries.slice(0, 100).map((item) => {
    if (!item || typeof item !== 'object') return null;
    if (item.private === true || ['private','owner','tenant','internal'].includes(item.visibility) || ['private','owner','tenant','internal'].includes(item.scope) || /private|user[_-]?content|tenant/iu.test(String(item.source ?? ''))) return null;
    const url = safeExternalUrl(category === 'images' ? item.pageUrl ?? item.url : item.url);
    if (!url) return null;
    const title = cleanText(item.title ?? item.pageTitle ?? item.imageTitle, 240) || new URL(url).hostname;
    const description = cleanText(item.description || item.snippet || item.alt || '', 650);
    const thumbnail = safeExternalUrl(category === 'images' ? item.imageUrl ?? item.thumbnail?.src ?? item.thumbnail : item.thumbnail?.src ?? item.thumbnail);
    const publishedAt = typeof item.publishedAt === 'string' && Number.isFinite(Date.parse(item.publishedAt)) ? new Date(item.publishedAt).toISOString() : null;
    const publisher = cleanText(item.publisher, 160) || new URL(url).hostname.replace(/^www\./u, '');
    return {
      title, url, displayUrl: new URL(url).hostname.replace(/^www\./u, ''), description,
      snippet: cleanText(item.snippet || description, 650), thumbnail, publisher, publishedAt,
      source, category: category === 'all' ? item.isProduct ? 'shopping' : item.isNews ? 'news' : item.isVideo ? 'videos' : item.isBook ? 'books' : 'web' : category,
      richMetadata: normalizeStructuredData(item, url),
      safety: cleanText(item.safety, 40) || 'unknown', safetyClassified: item.safetyClassified === true,
      ...(typeof item.width === 'number' && item.width > 0 ? { width: item.width } : {}),
      ...(typeof item.height === 'number' && item.height > 0 ? { height: item.height } : {}),
      ...(typeof item.id === 'number' ? { id: item.id } : {}),
      ...(typeof item.score === 'number' && Number.isFinite(item.score) ? { score: item.score } : {}),
      ...(category === 'news' ? { age: cleanText(item.age ?? '', 50) } : {}),
      provenance: { kind: source === 'bazaara_index' ? 'owned-public-index' : 'external-provider', provider: source === 'bazaara_index' ? 'Bazaara owned index' : 'Brave Search API', sourceUrl: url, retrievedAt, crawledAt: cleanText(item.crawledAt ?? item.fetchedAt ?? '', 50) || null, publishedAt, visibility: 'public', ...(source === 'bazaara_index' && item.provenance && typeof item.provenance === 'object' ? { method: ['operator-import','robots-crawl','index-submission','legacy-index'].includes(item.provenance.method) ? item.provenance.method : null, license: cleanText(item.provenance.license, 200) || null, attribution: cleanText(item.provenance.attribution, 300) || null, importedAt: cleanText(item.provenance.importedAt, 50) || null, format: ['html','text','markdown','pdf'].includes(item.provenance.format) ? item.provenance.format : null, contentHash: /^[a-f0-9]{64}$/u.test(item.provenance.contentHash || '') ? item.provenance.contentHash : null } : {}) },
      ...(item.place && typeof item.place === 'object' ? { place: normalizePlace(item.place) } : {}),
    };
  }).filter(Boolean);
  const total = typeof response.total === 'number' && response.total >= 0 ? response.total : null;
  return { results: normalized, hasMore: category !== 'images' && (total != null ? (Number(response.page) || 1) * (Number(response.count) || 10) < total : normalized.length >= 10), ...(total != null ? { total } : {}) };
}

function normalizePlace(raw) {
  const latitude = Number(raw.latitude ?? raw.lat), longitude = Number(raw.longitude ?? raw.lon);
  return { name: cleanText(raw.name, 160), address: cleanText(raw.address, 350), latitude: Number.isFinite(latitude) && Math.abs(latitude) <= 90 && raw.latitude != null ? latitude : null, longitude: Number.isFinite(longitude) && Math.abs(longitude) <= 180 && raw.longitude != null ? longitude : null, categories: Array.isArray(raw.categories) ? raw.categories.map(value => cleanText(value, 80)).filter(Boolean).slice(0, 8) : [], telephone: cleanText(raw.telephone, 80) || null, openingHours: cleanText(raw.openingHours, 200) || null };
}
