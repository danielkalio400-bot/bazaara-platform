// BAZID_BCLOUD_BULK01
import { proxyBazId } from "../../../../../../../lib/native-api-proxy";
export const dynamic = "force-dynamic";
export async function POST(request: Request, context: {params:Promise<{id:string}>}) {
  const {id}=await context.params;
  return proxyBazId(request, `/v1/bcloud/uploads/${encodeURIComponent(id)}/complete`);
}
