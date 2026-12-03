import { NextRequest } from 'next/server';
import { bridgeMap } from '../map/_bridge';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
/** Explicit geocoding submit. Autocomplete is served only by the owned place index. */
export async function GET(request: NextRequest) {
  if (request.nextUrl.searchParams.get('status') === '1') return bridgeMap(request, '/capabilities');
  const params = new URLSearchParams(request.nextUrl.searchParams); params.set('geocode', '1');
  return bridgeMap(request, '/search', params);
}
