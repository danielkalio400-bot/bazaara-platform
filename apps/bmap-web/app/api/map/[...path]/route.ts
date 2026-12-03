import { NextRequest } from 'next/server';
import { bridgeMap } from '../_bridge';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
async function handler(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  return bridgeMap(request, '/' + path.join('/'), request.nextUrl.searchParams);
}
export const GET = handler;
export const POST = handler;
export const DELETE = handler;
