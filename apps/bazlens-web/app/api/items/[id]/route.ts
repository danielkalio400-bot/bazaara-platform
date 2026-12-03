import { NextRequest } from 'next/server';
import { savedScanProxy } from '../_proxy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return savedScanProxy(request, id);
}
