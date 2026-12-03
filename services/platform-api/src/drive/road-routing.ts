import { createHash } from 'node:crypto';
import { z } from 'zod';
import { env } from '../config.js';
import { AppError } from '../errors.js';
import { distanceMeters } from './domain.js';
import { providerJSON, providerURL } from './provider-http.js';
type Point = { latitude: number; longitude: number };
const coordinate = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
const stepSchema = z.object({name:z.string().optional(),distance:z.number().optional(),maneuver:z.object({type:z.string(),modifier:z.string().optional(),location:coordinate})});
const routeSchema = z.object({ code: z.literal('Ok'), routes: z.array(z.object({ distance: z.number().min(1).max(500000), duration: z.number().min(1).max(86400), legs:z.array(z.object({steps:z.array(stepSchema).optional()})).optional(), geometry: z.object({ type: z.literal('LineString'), coordinates: z.array(coordinate).min(2).max(10000) }) })).min(1) });
export const roadRoutingAvailable = () => env.DRIVE_ROUTER_KIND === 'OSRM' && Boolean(env.DRIVE_ROUTER_URL);
export async function roadRoute(pickup: Point, dropoff: Point) {
  if (!roadRoutingAvailable()) throw new AppError('CONFIGURATION_REQUIRED', 'Connect a road-routing provider before live pricing', 503);
  const root = providerURL(env.DRIVE_ROUTER_URL, env.DRIVE_LIVE_ENABLED || env.NODE_ENV === 'production');
  if (root.search) throw new AppError('CONFIGURATION_REQUIRED', 'The routing base URL cannot contain query parameters', 503);
  root.pathname = root.pathname.replace(/\/$/, '') + `/route/v1/driving/${pickup.longitude},${pickup.latitude};${dropoff.longitude},${dropoff.latitude}`;
  root.search = new URLSearchParams({ alternatives: 'false', steps: 'true', geometries: 'geojson', overview: 'simplified', radiuses: '200;200' }).toString();
  const parsed = routeSchema.safeParse(await providerJSON(root, { headers: { 'user-agent': env.DRIVE_PROVIDER_USER_AGENT, ...(env.DRIVE_ROUTER_TOKEN ? { authorization: `Bearer ${env.DRIVE_ROUTER_TOKEN}` } : {}) } }));
  if (!parsed.success) throw new AppError('PROVIDER_UNAVAILABLE', 'The road-routing result could not be verified', 503);
  const route = parsed.data.routes[0]!;
  const points = route.geometry.coordinates;
  const first = points[0]!, last = points.at(-1)!;
  if (route.distance < distanceMeters(pickup, dropoff) * .85 || distanceMeters(pickup, { longitude: first[0], latitude: first[1] }) > 210 || distanceMeters(dropoff, { longitude: last[0], latitude: last[1] }) > 210)
    throw new AppError('PROVIDER_UNAVAILABLE', 'The road route does not match the selected locations', 503);
  const instructions=(route.legs??[]).flatMap(leg=>leg.steps??[]).slice(0,500).map(step=>({text:(step.maneuver.type==='arrive'?'Arrive at your destination':step.maneuver.type==='depart'?'Head onto':(step.maneuver.type+' '+(step.maneuver.modifier??'')))+(step.name?' '+step.name:''),latitude:step.maneuver.location[1],longitude:step.maneuver.location[0]}));
  return { instructions, source: 'OSRM' as const, distanceMeters: Math.round(route.distance), durationSeconds: Math.round(route.duration), geometry: route.geometry, trafficAware: false, calculatedAt: new Date().toISOString(), reference: createHash('sha256').update(JSON.stringify(route)).digest('hex').slice(0, 24) };
}

const placesSchema = z.array(z.object({ place_id: z.union([z.number(), z.string()]), display_name: z.string().min(2).max(1000), lat: z.coerce.number().min(-90).max(90), lon: z.coerce.number().min(-180).max(180) })).max(10);
export const addressSearchAvailable = () => Boolean(env.DRIVE_GEOCODER_URL);
export async function searchAddresses(query: string, near?: Point) {
  const url = providerURL(env.DRIVE_GEOCODER_URL, env.DRIVE_LIVE_ENABLED || env.NODE_ENV === 'production');
  url.searchParams.set('q', query); url.searchParams.set('format', 'jsonv2'); url.searchParams.set('limit', '5'); url.searchParams.set('accept-language', env.LOCALE);
  if (near) url.searchParams.set('viewbox', [Math.max(-180, near.longitude - .5), Math.min(90, near.latitude + .5), Math.min(180, near.longitude + .5), Math.max(-90, near.latitude - .5)].join(','));
  const parsed = placesSchema.safeParse(await providerJSON(url, { headers: { 'user-agent': env.DRIVE_PROVIDER_USER_AGENT, ...(env.DRIVE_GEOCODER_TOKEN ? { authorization: `Bearer ${env.DRIVE_GEOCODER_TOKEN}` } : {}) } }, 300000));
  if (!parsed.success) throw new AppError('PROVIDER_UNAVAILABLE', 'Address search returned an invalid result', 503);
  return parsed.data.slice(0, 5).map(p => ({ id: String(p.place_id), label: p.display_name.slice(0, 240), latitude: p.lat, longitude: p.lon }));
}

export async function reverseOperatingArea(point: Point) {
  const endpoint = process.env.DRIVE_GEOCODER_REVERSE_URL;
  if (!endpoint) throw new AppError('CONFIGURATION_REQUIRED', 'Automatic address lookup is unavailable.', 503);
  const url = providerURL(endpoint, env.DRIVE_LIVE_ENABLED || env.NODE_ENV === 'production');
  url.searchParams.set('lat', String(point.latitude));
  url.searchParams.set('lon', String(point.longitude));
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('addressdetails', '1');
  url.searchParams.set('zoom', '16');
  const result = z.object({ address: z.record(z.string(), z.string()) }).safeParse(await providerJSON(url, {
    headers: { 'user-agent': env.DRIVE_PROVIDER_USER_AGENT, ...(env.DRIVE_GEOCODER_TOKEN ? { authorization: `Bearer ${env.DRIVE_GEOCODER_TOKEN}` } : {}) },
  }));
  if (!result.success) throw new AppError('PROVIDER_UNAVAILABLE', 'No address was found at this point.', 503);
  const address = result.data.address;
  const parts = [address.road, address.neighbourhood || address.suburb,
    address.city || address.town || address.village || address.county, address.state, address.country];
  const label = [...new Set(parts.flatMap(value => value?.trim() ? [value.trim()] : []))].join(', ').slice(0, 240);
  if (label.length < 3) throw new AppError('PROVIDER_UNAVAILABLE', 'No address was found at this point.', 503);
  return label;
}
