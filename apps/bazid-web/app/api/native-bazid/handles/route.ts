import { proxyBazId } from "../../../../lib/native-api-proxy";
export const dynamic = "force-dynamic";
export async function GET(request: Request) { const handle = new URL(request.url).searchParams.get("handle") ?? ""; return proxyBazId(request, `/v1/bazid/handles/availability?handle=${encodeURIComponent(handle)}`); }
