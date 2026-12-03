import {NextRequest} from 'next/server';
import {relay} from '../../_proxy';
export async function DELETE(req: NextRequest, ctx: {params: Promise<{id: string}>}) {
  const {id} = await ctx.params;
  return relay(req, '/api/v1/items/' + encodeURIComponent(id));
}
