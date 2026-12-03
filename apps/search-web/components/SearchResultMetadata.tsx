'use client';

import '../app/search-production-v15.css';

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function text(value: unknown, maximum = 160): string { return typeof value === 'string' ? value.trim().slice(0, maximum) : ''; }
function httpUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : null; }
  catch { return null; }
}
function dateLabel(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T|$)/.test(value)) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : null;
}
function durationLabel(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const match = value.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/i);
  if (match && match.slice(1).some(Boolean)) {
    const seconds = Number(match[1] || 0) * 3600 + Number(match[2] || 0) * 60 + Number(match[3] || 0);
    if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 604800) return null;
    const hours = Math.floor(seconds / 3600), minutes = Math.floor((seconds % 3600) / 60);
    const remainder = Math.floor(seconds % 60);
    return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}` : `${minutes}:${String(remainder).padStart(2, '0')}`;
  }
  return /^(?:\d{1,3}:)?\d{1,3}:[0-5]\d$/.test(value) ? value : null;
}
function priceLabel(price: unknown, currency: unknown): string | null {
  const value = typeof price === 'number' ? price : typeof price === 'string' && /^\d+(?:\.\d+)?$/.test(price) ? Number(price) : NaN;
  const code = text(currency, 3).toUpperCase();
  if (!Number.isFinite(value) || value < 0 || value > 1e15 || !/^[A-Z]{3}$/.test(code)) return null;
  try { return new Intl.NumberFormat('en', { style: 'currency', currency: code, maximumFractionDigits: 2 }).format(value); }
  catch { return null; }
}
function availabilityLabel(value: unknown): string | null {
  const term = text(value).replace(/^https?:\/\/schema\.org\//, '').toLowerCase();
  return ({ instock: 'In stock', outofstock: 'Out of stock', preorder: 'Preorder', presale: 'Presale', soldout: 'Sold out', discontinued: 'Discontinued', limitedavailability: 'Limited availability', onlineonly: 'Online only', instoreonly: 'In store only' } as Record<string, string>)[term] || null;
}

/** Small, source-declared metadata. Its presence does not imply verification or live availability. */
export default function SearchResultMetadata({ result, newTab = true }: { result?: unknown; newTab?: boolean }) {
  const item = record(result);
  const url = httpUrl(item.url);
  if (!url) return null;
  const provenance = record(item.provenance), rich = record(item.richMetadata);
  const product = record(rich.product), video = record(rich.video), book = record(rich.book), place = record(item.place);
  const kind = provenance.kind;
  const source = kind === 'owned-private-index' ? 'Your private index' : kind === 'public-ecosystem' ? text(provenance.provider) || 'Public Bazaara' : kind === 'owned-public-index' ? 'Bazaara index' : kind === 'external-provider' ? text(provenance.provider) || 'External provider' : kind === 'external-geocoding' ? text(provenance.provider) || 'Place source' : item.source === 'bazaara_index' ? 'Bazaara index' : item.source === 'brave' ? 'Brave Search API' : '';
  const retrievedAt = dateLabel(provenance.retrievedAt), crawledAt = dateLabel(provenance.crawledAt);
  const publishedAt = dateLabel(provenance.publishedAt) || dateLabel(item.publishedAt);
  const duration = durationLabel(video.duration), uploadedAt = dateLabel(video.uploadDate);
  const author = text(book.author), isbn = text(book.isbn, 50);
  const validIsbn = /^(?=[\dXx -]{10,20}$)[\dXx][\dXx -]+[\dXx]$/.test(isbn) ? isbn : '';
  const width = typeof item.width === 'number' && Number.isInteger(item.width) && item.width > 0 && item.width < 100000 ? item.width : null;
  const height = typeof item.height === 'number' && Number.isInteger(item.height) && item.height > 0 && item.height < 100000 ? item.height : null;
  const offers = Array.isArray(product.offers) ? product.offers.slice(0, 3).flatMap(raw => {
    const offer = record(raw), price = priceLabel(offer.price, offer.currency);
    // The adapter explicitly distinguishes a stored source snapshot from a live feed.
    if (!price || offer.live !== false) return [];
    return [{ price, merchant: text(offer.merchant), url: httpUrl(offer.url) || url, observedAt: dateLabel(offer.observedAt), availability: availabilityLabel(offer.availability) }];
  }) : [];
  const lat = typeof place.lat === 'number' && Number.isFinite(place.lat) && Math.abs(place.lat) <= 90 ? place.lat : null;
  const lon = typeof place.lon === 'number' && Number.isFinite(place.lon) && Math.abs(place.lon) <= 180 ? place.lon : null;
  const address = text(place.address, 400), attribution = text(place.attribution || provenance.attribution, 300);
  const mapUrl = httpUrl(place.mapUrl);
  const hasPlace = lat !== null && lon !== null;
  if (!source && !publishedAt && !duration && !uploadedAt && !author && !validIsbn && !offers.length && !hasPlace && !(width && height)) return null;
  const target = newTab ? '_blank' : '_self';
  return <div className="bz15-result-metadata" aria-label="Source metadata">
    <div className="bz15-metadata-line">
      {source && <span className="bz15-result-source">{source}</span>}
      {publishedAt && <span>Published <time dateTime={publishedAt}>{publishedAt}</time></span>}
      {crawledAt ? <span>Indexed <time dateTime={crawledAt}>{crawledAt}</time></span> : retrievedAt && <span>Retrieved <time dateTime={retrievedAt}>{retrievedAt}</time></span>}
      {duration && <span>Video · {duration}</span>}
      {uploadedAt && <span>Uploaded <time dateTime={uploadedAt}>{uploadedAt}</time></span>}
      {author && <span>Author: {author}</span>}
      {validIsbn && <span>ISBN {validIsbn}</span>}
      {width && height && <span>{width} × {height}</span>}
    </div>
    {offers.length > 0 && <div className="bz15-product-snapshots">
      {offers.map((offer, index) => <div key={`${offer.url}-${index}`}><a href={offer.url} target={target} rel="noopener noreferrer" referrerPolicy="no-referrer"><strong>{offer.price}</strong><span>{offer.merchant || 'View source offer'} ↗</span></a><small>Source snapshot · {offer.observedAt || 'date not supplied'}{offer.availability ? ` · Declared: ${offer.availability}` : ''}</small></div>)}
      <p>Prices and availability come from the source at capture time. Check the merchant for current details.</p>
    </div>}
    {hasPlace && <div className="bz15-place-metadata">
      {address && <span>{address}</span>}
      <span>Coordinates: {lat.toFixed(5)}, {lon.toFixed(5)}</span>
      {mapUrl && <a href={mapUrl} target={target} rel="noopener noreferrer" referrerPolicy="no-referrer">Open map ↗</a>}
      {attribution && <small>{attribution}</small>}
    </div>}
  </div>;
}
