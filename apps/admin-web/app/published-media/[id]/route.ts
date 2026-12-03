export const dynamic = "force-dynamic";

export async function GET(_request:Request,{params}:{params:Promise<{id:string}>}) {
  const {id}=await params;
  if (!/^[a-f0-9-]{36}$/i.test(id)) return new Response(null,{status:404});
  try {
    const url=new URL("/v1/ecosystem/media/"+id,process.env.PLATFORM_API_ORIGIN||process.env.NEXT_PUBLIC_API_BASE_URL||"http://127.0.0.1:4000");
    const result=await fetch(url,{cache:"no-store",redirect:"error",signal:AbortSignal.timeout(5000)});
    const mime=result.headers.get("content-type")?.split(";")[0] ?? "";
    if(!result.ok || !["image/png","image/jpeg","image/webp"].includes(mime)) return new Response(null,{status:result.ok?502:result.status});
    return new Response(result.body,{headers:{"Content-Type":mime,"Cache-Control":"no-store","Content-Security-Policy":"default-src 'none'; sandbox","X-Content-Type-Options":"nosniff"}});
  } catch { return new Response(null,{status:503}); }
}
