import { proxyBazId } from "../../../../../lib/native-api-proxy";
type Context={params:Promise<{path?:string[]}>};
async function relay(req:Request,ctx:Context){const {path=[]}=await ctx.params;const suffix=path.join("/");if(!/^(?:totp(?:\/(?:setup|confirm))?|passkeys(?:\/(?:options|verify|[a-zA-Z0-9_-]+))?|auth\/passkey\/(?:options|verify)|devices(?:\/(?:options|verify|recovery|[a-zA-Z0-9_-]+))?|recovery\/requests(?:\/[a-zA-Z0-9_-]+(?:\/(?:proof|reset|cancel))?)?)$/.test(suffix))return Response.json({error:{message:"Invalid security route."}},{status:404});return proxyBazId(req,"/v1/bazid/"+suffix);}
export const GET=relay;
export const POST=relay;
export const DELETE=relay;
