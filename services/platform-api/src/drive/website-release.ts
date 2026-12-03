import { driveReleaseTargets, type DriveRelease, type DriveReleaseSection, type DriveWebsiteMarket } from '@bazaara/contracts';
import { AppError } from '../errors.js';

export function canonicalStoreUrl(section: DriveReleaseSection, market: DriveWebsiteMarket, value: string) {
  const target = driveReleaseTargets[section];
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) throw new Error('Invalid store address.');
  if (target.platform === 'android' && url.hostname === 'play.google.com' && url.pathname === '/store/apps/details' &&
      url.searchParams.getAll('id').length === 1 && url.searchParams.get('id') === target.identifier) {
    return 'https://play.google.com/store/apps/details?' + new URLSearchParams({ id: target.identifier, hl: 'en', gl: market });
  }
  const item = url.pathname.match(/^\/[a-z]{2}\/app\/(?:[a-z0-9-]+\/)?id([1-9]\d{5,14})\/?$/i);
  if (target.platform === 'ios' && url.hostname === 'apps.apple.com' && item)
    return `https://apps.apple.com/${market.toLowerCase()}/app/id${item[1]}`;
  throw new Error('Choose the official store listing for this Drive app and platform.');
}

async function readStoreMetadata(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) return '';
  const decoder = new TextDecoder();
  let result = '';
  let size = 0;
  try {
    while (size < 384_000) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      result += decoder.decode(value, { stream: true });
      if (result.includes('</head>')) break;
    }
    return result + decoder.decode();
  } finally { await reader.cancel().catch(() => undefined); }
}

export async function verifyDriveStoreListing(
  section: DriveReleaseSection, market: DriveWebsiteMarket, release: DriveRelease, fetcher = fetch,
): Promise<DriveRelease> {
  const target = driveReleaseTargets[section];
  let storeUrl: string;
  try { storeUrl = canonicalStoreUrl(section, market, release.storeUrl); }
  catch { throw new AppError('BAD_REQUEST', 'Use the official store address for the selected Drive app.', 400); }
  const lookup = new URL('https://itunes.apple.com/lookup');
  lookup.searchParams.set('bundleId', target.identifier);
  lookup.searchParams.set('country', market.toLowerCase());
  const address = target.platform === 'ios' ? lookup.href : storeUrl;
  let verified = false;
  try {
    const response = await fetcher(address, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(6500) });
    if (response.ok) {
      if (target.platform === 'ios') {
        const { results } = await response.json();
        verified = Array.isArray(results) && results.some(app => app.bundleId === target.identifier &&
          typeof app.trackId === 'number' && storeUrl.endsWith('/id' + app.trackId) &&
          app.version === release.version && app.currentVersionReleaseDate?.slice(0, 10) === release.releaseDate);
      } else {
        // Google Play does not reliably expose a single version. The reviewer supplies version evidence.
        const html = await readStoreMetadata(response);
        const canonical = html.match(/<link\s+[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)/i)?.[1]
          ?? html.match(/<meta\s+[^>]*property=["']og:url["'][^>]*content=["']([^"']+)/i)?.[1];
        verified = Boolean(canonical &&
          canonicalStoreUrl(section, market, canonical.replaceAll('&amp;', '&')) === storeUrl &&
          /property=["']og:title["']/i.test(html));
      }
    } else await response.body?.cancel();
  } catch { /* fail closed when a storefront cannot be verified */ }
  if (!verified) throw new AppError('CONFLICT', 'The public store listing could not be verified for this app and market.', 409);
  return { ...release, storeUrl, verifiedAt: new Date().toISOString() };
}
