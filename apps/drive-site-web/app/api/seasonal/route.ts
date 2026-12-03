import { websiteMarket } from '../../../components/PublishedContent';
import { driveSeasonalPresentation, type DriveSeasonalRelease } from '../../../../../packages/contracts/src/drive-seasonal';

export const dynamic = 'force-dynamic';
const respond = (release: DriveSeasonalRelease | null) => Response.json({ release }, { headers: { 'Cache-Control': 'no-store' } });

export async function GET() {
  const configured = process.env.DRIVE_SITE_CONTENT_API_ORIGIN ||
    (process.env.NODE_ENV === 'development' ? 'http://127.0.0.1:4000' : '');
  if (!configured) return respond(null);
  try {
    const origin = new URL(configured);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname);
    if (origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash ||
        !(origin.protocol === 'https:' || (origin.protocol === 'http:' && local))) return respond(null);
    const result = await fetch(new URL('/v1/drive/seasonal', origin), {
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(2500),
    });
    if (!result.ok) return respond(null);
    const { release } = await result.json() as { release: DriveSeasonalRelease | null };
    if (release?.market !== websiteMarket() || !driveSeasonalPresentation(release)) return respond(null);
    return respond(release);
  } catch {
    return respond(null);
  }
}
