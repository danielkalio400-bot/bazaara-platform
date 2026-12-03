import { NextRequest } from 'next/server';
import { proxySearch, searchJson } from './_gateway';
import { proxyPersonalSearch } from './_personal';
export async function GET(req: NextRequest) {
  if (req.nextUrl.searchParams.get('source') === 'personal') return searchJson({ code: 'PERSONAL_SEARCH_POST_REQUIRED', message: 'Use the personal Search control to submit a private request.' }, { status: 405, headers: { Allow: 'POST' } });
  return proxySearch(req, '/v1/search');
}
export async function POST(req: NextRequest) { return proxyPersonalSearch(req); }
