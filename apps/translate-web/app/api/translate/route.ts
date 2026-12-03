import {NextRequest, NextResponse} from 'next/server';
import {boundedText, providerEndpoint, release, translate} from '../../../../../services/translate-api/src/provider.mjs';
import {sameOrigin} from '../_proxy';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = {'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff'};
export async function GET() {
  return NextResponse.json({configured: providerEndpoint() !== null, provider: 'LibreTranslate-compatible', release, capabilities: {text: true, languageDetection: 'provider-dependent', offlinePacks: false}}, {headers});
}
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return NextResponse.json({message: 'Origin rejected.', release}, {status: 403, headers});
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type') || '')) return NextResponse.json({message: 'Use application/json.', release}, {status: 415, headers});
  try {
    const input = JSON.parse(await boundedText(req));
    return NextResponse.json(await translate(input, process.env, req.signal), {headers});
  } catch (e) {
    const err = e as Error & {status?: number};
    return NextResponse.json({message: err.status ? err.message : 'Expected a bounded JSON request body.', release}, {status: err.status || 400, headers});
  }
}
