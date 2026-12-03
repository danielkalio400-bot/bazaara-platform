import { verifiedUser } from '../../../../../../../packages/platform-sync/src/next-gateway';

async function handle(request: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  const { path = [] } = await params;
  const deleting = request.method === 'DELETE';
  const headers = { 'cache-control': 'private, no-store' };
  const fail = (status: number, error: string) => Response.json({ error }, { status, headers });
  if (deleting ? path.length !== 1 || !/^[\w-]{1,96}$/.test(path[0]!) : path.length !== 0) {
    return fail(404, 'Extension route unavailable.');
  }
  try {
    const user = await verifiedUser(request);
    const secret = process.env.MARKETPLACE_INTERNAL_SECRET;
    if (!secret) return fail(503, 'The Marketplace extensions service is unavailable.');
    const origin = new URL(process.env.MARKETPLACE_API_ORIGIN ?? 'http://127.0.0.1:4047');
    if (origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash
      || (origin.protocol !== 'https:' && !(origin.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname)))) {
      return fail(503, 'The Marketplace extensions service is unavailable.');
    }
    const body = request.method === 'POST' ? await request.text() : undefined;
    if (body && new TextEncoder().encode(body).length > 16_384) return fail(413, 'The extension exceeds the size limit.');
    const upstream = await fetch(new URL('/api/v1/items' + (deleting ? '/' + encodeURIComponent(path[0]!) : ''), origin), {
      method: request.method, body, cache: 'no-store', redirect: 'error',
      signal: AbortSignal.timeout(8_000),
      headers: { 'content-type': 'application/json', 'x-bazaara-internal': secret, 'x-bazaara-user': user },
    });
    if (!upstream.ok) {
      await upstream.body?.cancel();
      if (upstream.status === 404) return fail(404, 'Extension could not be found.');
      if (upstream.status === 400) return fail(400, 'Check the extension details and try again.');
      return fail(503, 'The Marketplace extensions service is unavailable.');
    }
    return Response.json(await upstream.json(), { status: upstream.status, headers });
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status === 401) return fail(401, 'Sign in with BazID to view your Marketplace extensions.');
    if (status === 403) return fail(403, 'This action must be submitted from Shopping.');
    return fail(503, 'The Marketplace extensions service is unavailable.');
  }
}

export { handle as GET, handle as POST, handle as DELETE };
