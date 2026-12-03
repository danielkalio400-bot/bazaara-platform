import {NextRequest,NextResponse} from 'next/server';
import {boundedText} from './feed-provider';
export function serviceOrigin(value:string){const url=new URL(value),loopback=['localhost','127.0.0.1','[::1]'].includes(url.hostname);if(url.username||url.password||url.pathname!=='/'||url.search||url.hash||(url.protocol!=='https:'&&!(url.protocol==='http:'&&loopback)))throw Error('Invalid service origin');return url.origin;}
export function sameOrigin(req:Request){const origin=req.headers.get('origin');return req.headers.get('sec-fetch-site')!=='cross-site'&&!!origin&&origin===new URL(req.url).origin;}
function reply(message:string,status:number){return NextResponse.json({message,error:message,release:'unified-2026'},{status,headers:{'cache-control':'private, no-store','x-content-type-options':'nosniff'}});}
export async function providerBFF(req:NextRequest,path:string){
 if(!/^\/api\/v1\/items(?:\/[a-zA-Z0-9%._-]+)?$/.test(path))return reply('Unknown service route.',404);
 if(!['GET','POST','DELETE'].includes(req.method))return reply('Method not allowed.',405);
 if(req.method!=='GET'&&!sameOrigin(req))return reply('Origin rejected.',403);
 if(req.method==='POST'&&!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')||''))return reply('Use application/json.',415);
 const secret=process.env.PRODUCT_INTERNAL_SECRET||'';if(secret.length<32||secret==='REPLACE_WITH_RANDOM_SECRET')return reply('The news library service needs its server connection configured.',503);
 let api:string,identity:string;try{api=serviceOrigin(process.env.PRODUCT_API_ORIGIN||'http://127.0.0.1:4040');identity=serviceOrigin(process.env.PLATFORM_API_ORIGIN||process.env.API_BASE_URL||'http://127.0.0.1:4000');}catch{return reply('Configure credential-free HTTPS or loopback service origins.',503);}
 const cookie=req.headers.get('cookie');if(!cookie)return reply('Sign in with BazID to open your news library.',401);
 let body:string|undefined;if(req.method==='POST'){try{body=await boundedText(req,32768);}catch{return reply('Request body is too large or incomplete.',413);}}
 let user:string;try{const me=await fetch(identity+'/v1/bazid/me',{headers:{cookie,accept:'application/json'},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)});if(!me.ok){await me.body?.cancel();return reply('Sign in with BazID to continue.',me.status===401?401:502);}const value=JSON.parse(await boundedText(me,65536));user=value.user?.id;if(typeof user!=='string'||!user||user.length>96||!/^[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/.test(user))return reply('Identity response is invalid.',502);}catch{return reply('BazID is unavailable. Your saved stories on this device remain available.',502);}
 try{const response=await fetch(api+path,{method:req.method,headers:{'content-type':'application/json','x-bazaara-internal':secret,'x-bazaara-user':user},body,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});return new NextResponse(await boundedText(response,1100000),{status:response.status,headers:{'content-type':'application/json','cache-control':'private, no-store','x-content-type-options':'nosniff'}});}catch{return reply('The news library service is temporarily unavailable.',502);}
}
