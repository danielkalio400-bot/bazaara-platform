import { NextRequest } from 'next/server';
import { bridgeMap } from '../../map/_bridge';
export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params; return bridgeMap(request, '/items/' + id);
}
