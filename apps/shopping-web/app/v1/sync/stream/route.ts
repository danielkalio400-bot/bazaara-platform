import { fileStreamProxy } from '../../../../../../packages/platform-sync/src/next-gateway';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
  return fileStreamProxy(
    request,
    process.env.MARKETPLACE_API_ORIGIN ?? 'http://127.0.0.1:4047',
    process.env.MARKETPLACE_INTERNAL_SECRET ?? '',
  );
}
