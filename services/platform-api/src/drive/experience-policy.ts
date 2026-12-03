import {z} from 'zod';
import {env} from '../config.js';
import {driveWebsiteDestination, driveWebsiteEntries, driveWebsiteLegalSections, type DriveWebsiteSection} from '@bazaara/contracts';
export const optionalChannels={tips:'DRIVE_PROMOTIONS',products:'DRIVE_NEWS',travel:'DRIVE_TRAVEL',partners:'DRIVE_PARTNERS',suggestions:'DRIVE_SUGGESTIONS'} as const;
export const deletionReasons=['NOT_USING','COST','CHANGE_PHONE','HARD_TO_USE','NOT_IN_CITY','OTHER'] as const;
export const deletionSchema=z.object({reason:z.enum(deletionReasons),detail:z.string().trim().max(500).default(''),password:z.string().min(1).max(300),confirm:z.literal(true),role:z.enum(['RIDER','DRIVER'])}).strict();
export const ratingSchema=z.object({stars:z.number().int().min(1).max(5),feedback:z.string().trim().max(500).default('')}).strict();
export function reliability(completed:number,cancelled:number){const total=completed+cancelled;return{completed,eligibleCancellations:cancelled,eligibleTrips:total,score:total?Math.round(500*completed/total)/100:null,completionRate:total?Math.round(100*completed/total):null};}
export const ELIGIBLE_CANCELLATION_REASONS=['Plans changed','Booked by mistake','Pickup location is wrong'];
export function safeWebsiteUrl(raw: unknown) { return driveWebsiteDestination(raw, env.NODE_ENV === 'development'); }

export function websiteLinks(role: 'RIDER' | 'DRIVER' = 'RIDER', market: 'NG' | 'GH' | null = null, published: ReadonlySet<string> = new Set()) {
  const development = env.NODE_ENV === 'development';
  const site = safeWebsiteUrl(process.env.DRIVE_SITE_URL?.trim() || (development ? 'http://localhost:3068' : null));
  const root = site ? new URL(site) : null;
  const base = root && root.pathname === '/' && !root.search && !root.hash ? root.origin : null;
  const links: Record<string, string | null> = {};
  const states: Record<string, 'published' | 'configured' | 'draft' | 'information' | 'unavailable'> = {};
  // Preserve explicitly configured legacy links for the current deployment market.
  const overrides: Record<string, string | undefined> = market === env.REGION ? {
    accessibility: process.env.BAZAARA_ACCESSIBILITY_URL,
    terms: role === 'DRIVER' ? process.env.BAZAARA_DRIVER_TERMS_URL : process.env.BAZAARA_RIDER_TERMS_URL || process.env.BAZAARA_TERMS_URL,
    acknowledgements: process.env.BAZAARA_ACKNOWLEDGEMENTS_URL,
    privacy: role === 'DRIVER' ? process.env.BAZAARA_DRIVER_PRIVACY_URL : process.env.BAZAARA_PRIVACY_URL,
  } : {};
  const existingDrafts = new Set(['rider-terms', 'driver-terms', 'privacy', 'accessibility', 'community', 'data-requests', 'cancellations-refunds']);
  for (const [key, , path] of driveWebsiteEntries(role)) {
    const slug = path.startsWith('/legal/') ? path.slice('/legal/'.length) : '';
    const legal = driveWebsiteLegalSections.includes(slug as DriveWebsiteSection);
    const override = !published.has(slug) && safeWebsiteUrl(overrides[key]);
    const state = override ? 'configured' : legal
      ? published.has(slug) ? 'published' : development && existingDrafts.has(slug) ? 'draft' : 'unavailable'
      : 'information';
    const url = base ? new URL(path, base) : null;
    if (url && market && (legal || key === 'updates' || key === 'celebrations')) url.searchParams.set('market', market);
    links[key] = override || (state !== 'unavailable' ? url?.href ?? null : null);
    states[key] = links[key] ? state : 'unavailable';
  }
  // Existing Earn clients keep their key, but use the same verified-release page.
  const driverDownloads = root?.protocol === 'https:' && base ? new URL('/download#driver', base) : null;
  if (driverDownloads && market) driverDownloads.searchParams.set('market', market);
  links.driver = driverDownloads?.href ?? null;
  links.logistics = safeWebsiteUrl(process.env.BAZAARA_LOGISTICS_DOWNLOAD_URL);
  return { links, states };
}
