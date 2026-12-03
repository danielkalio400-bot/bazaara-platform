import { proxyCartRequest } from '../../bazaara-cart/proxy';

async function handle(request: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  const { path = [] } = await params;
  const method = request.method;
  const publicList = method === 'GET' && !path.length;
  const privateList = method === 'GET' && path.length === 1 && path[0] === 'mine';
  const create = method === 'POST' && !path.length;
  const archive = method === 'DELETE' && path.length === 1 && /^[a-f0-9]{64}$/.test(path[0]!);
  const fail = (status: number, message: string) => Response.json({ error: { message } }, {
    status, headers: { 'cache-control': 'private, no-store' },
  });
  if (!publicList && !privateList && !create && !archive) return fail(404, 'Classified route unavailable.');
  const source = new URL(request.url);
  if ((create || archive) && request.headers.get('origin') !== source.origin) {
    return fail(403, 'This action must be submitted from Shopping.');
  }
  if (!publicList && !request.headers.get('cookie')) return fail(401, 'Sign in with BazID to manage your listings.');
  if (Number(request.headers.get('content-length')) > 8192) return fail(413, 'The listing exceeds the size limit.');
  const query = new URLSearchParams();
  if (publicList) for (const key of ['country', 'page']) {
    const value = source.searchParams.get(key);
    if (value) query.set(key, value);
  }
  return proxyCartRequest(request, '/v1/shopping/classifieds' + (path.length ? '/' + path[0] : '') + (query.size ? '?' + query : ''));
}

export { handle as GET, handle as POST, handle as DELETE };
