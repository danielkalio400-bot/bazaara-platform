import { NextRequest } from 'next/server';
import { proxySearch, searchJson } from '../search/_gateway';
import { personalSearchConfigurationStatus } from '../search/_personal';
export async function GET(req: NextRequest) {
  const response = await proxySearch(req, '/v1/status');
  if (!response.ok) return response;
  const body = await response.json() as Record<string, unknown>;
  const personal = { ...personalSearchConfigurationStatus(), authenticated: false, available: false, reason: 'Choose Your private content to verify your BazID session and search your permitted private index.' };
  const sources = body.sources && typeof body.sources === 'object' && !Array.isArray(body.sources) ? body.sources as Record<string, unknown> : {};
  return searchJson({ ...body, personal, sources: { ...sources, personal } }, { status: 200 });
}
