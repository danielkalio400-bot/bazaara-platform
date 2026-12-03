import { NextRequest, NextResponse } from 'next/server';
import { boundedText, sameOrigin, serviceOrigin } from '../_security';

const headers = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' };
const reply = (error: string, status: number) => NextResponse.json({ error, message: error }, { status, headers });
const subject = (value: unknown): value is string => typeof value === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/.test(value) && value !== 'local-dev';
const isJson = (response: Request | Response) => /^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type') || '');

export async function savedScanProxy(request: NextRequest, id?: string) {
  const method = request.method;
  if (!['GET', 'POST', 'DELETE'].includes(method) || (method === 'DELETE') !== (id !== undefined)) return reply('Method not allowed.', 405);
  if (id !== undefined && !/^[a-f0-9-]{36}$/i.test(id)) return reply('Invalid scan identifier.', 400);
  if (request.nextUrl.search) return reply('Unsupported scan query.', 400);
  if (method !== 'GET' && !sameOrigin(request)) return reply('Use your saved scans on this site.', 403);
  const cookieName = process.env.BAZID_COOKIE_NAME || 'bazid_session';
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(cookieName)) return reply('Configure the BazID session cookie.', 503);
  const session = request.cookies.get(cookieName)?.value;
  if (!session || session.length > 4096 || /[\u0000-\u0020\u007f;,\\]/.test(session)) return reply('Sign in with BazID to access your saved scans.', 401);
  let api: string, identity: string;
  const secret = process.env.PRODUCT_INTERNAL_SECRET || '';
  try {
    api = serviceOrigin(process.env.PRODUCT_API_ORIGIN || 'http://127.0.0.1:4041');
    identity = serviceOrigin(process.env.BAZID_API_ORIGIN || process.env.API_BASE_URL || 'http://127.0.0.1:4000');
    if (secret.length < 32 || secret === 'REPLACE_WITH_RANDOM_SECRET') throw new Error('Missing service secret.');
  } catch { return reply('Configure the saved-scan service and its server secret.', 503); }
  let body: string | undefined;
  if (method === 'POST') {
    if (!isJson(request)) return reply('Use application/json for scan notes.', 415);
    let value: unknown;
    try { value = JSON.parse(await boundedText(request, 32_768)); }
    catch (error) { return reply('Scan notes are too large or invalid.', error instanceof SyntaxError || error instanceof TypeError ? 400 : 413); }
    const item = value as { title?: unknown; body?: unknown } | null;
    if (!item || Array.isArray(item) || typeof item !== 'object' || Object.keys(item).some(key => !['title', 'body'].includes(key)) || typeof item.title !== 'string' || !item.title.trim() || item.title.length > 120 || /[\u0000-\u001f\u007f]/.test(item.title) || typeof item.body !== 'string' || item.body.length > 4000) return reply('Use a title of at most 120 characters and notes of at most 4000 characters.', 400);
    body = JSON.stringify({ title: item.title, body: item.body });
  }
  let user: string;
  try {
    const me = await fetch(identity + '/v1/bazid/me', { headers: { accept: 'application/json', cookie: `${cookieName}=${encodeURIComponent(session)}` }, cache: 'no-store', redirect: 'error', signal: AbortSignal.any([request.signal, AbortSignal.timeout(8000)]) });
    if (!me.ok) { await me.body?.cancel(); return reply('Your BazID session could not be verified.', me.status === 401 || me.status === 403 ? 401 : 502); }
    if (!isJson(me)) { await me.body?.cancel(); return reply('Your BazID session could not be verified.', 502); }
    const profile = JSON.parse(await boundedText(me, 65_536));
    if (!subject(profile?.user?.id)) return reply('Your BazID session could not be verified.', 502);
    user = profile.user.id;
  } catch { return reply('BazID is unavailable. Your scan notes are preserved.', 502); }
  try {
    const path = '/api/v1/items' + (id ? '/' + encodeURIComponent(id) : '');
    const response = await fetch(api + path, { method, headers: { accept: 'application/json', 'content-type': 'application/json', 'x-bazaara-internal': secret, 'x-bazaara-user': user }, body, cache: 'no-store', redirect: 'error', signal: AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]) });
    if (!isJson(response)) { await response.body?.cancel(); return reply('The saved-scan service returned an invalid response.', 502); }
    const data = await boundedText(response, 8_000_000);
    JSON.parse(data);
    return new NextResponse(data, { status: response.status, headers: { ...headers, 'content-type': 'application/json; charset=utf-8' } });
  } catch { return reply('Saved scans are unavailable. Your scan notes are preserved.', 502); }
}
