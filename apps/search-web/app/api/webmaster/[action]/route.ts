import {NextRequest,NextResponse} from 'next/server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const paths=new Set(['properties','verify','inspect','recrawl','sitemaps','removals']);
const headers={'cache-control':'private, no-store','vary':'Cookie','x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-robots-tag':'noindex, nofollow'};
const reply=(data:unknown,status=200)=>NextResponse.json(data,{status,headers});
function origin(value:string){const url=new URL(value);if(url.username||url.password||url.search||url.hash||url.pathname!=='/'||(url.protocol!=='https:'&&!(url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname))))throw Error('Invalid service configuration.');return url.origin;}
async function text(stream:ReadableStream<Uint8Array>|null,limit:number){if(!stream)return '';const reader=stream.getReader(),parts:Uint8Array[]=[];let size=0;try{for(;;){const chunk=await reader.read();if(chunk.done)break;size+=chunk.value.byteLength;if(size>limit){await reader.cancel();throw Error('Payload exceeds its limit.');}parts.push(chunk.value);}}finally{reader.releaseLock();}const bytes=new Uint8Array(size);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.byteLength;}return new TextDecoder('utf-8',{fatal:true}).decode(bytes);}
async function handle(request:NextRequest,action:string){
 if(!paths.has(action)||!['GET','POST'].includes(request.method)||request.method==='GET'&&!['properties','inspect','removals'].includes(action)||request.method==='POST'&&action==='inspect')return reply({error:'Unsupported webmaster operation.'},405);
 if(request.method==='POST'){let expected='';try{const host=request.headers.get('host');if(host&&!/[\s,\/\\?#@]/.test(host))expected=new URL(request.nextUrl.protocol+'//'+host).origin;}catch{}if(!expected||request.headers.get('origin')!==expected||request.headers.get('sec-fetch-site')==='cross-site')return reply({error:'Cross-site request rejected.'},403);}
 const cookieName=process.env.BAZID_COOKIE_NAME||'bazid_session';if(!/^[!#$%&'*+\-.^_`|~0-9A-Za-z]{1,100}$/.test(cookieName))return reply({error:'Webmaster identity configuration is invalid.'},503);
 const cookie=request.cookies.get(cookieName)?.value;if(!cookie||cookie.length>2048)return reply({error:'Sign in with BazID to manage your websites.'},401);
 const key=process.env.BAZAARA_WEBMASTER_KEY;if(!key||key.length<32)return reply({error:'The webmaster service is not configured. Your domain has not been submitted.'},503);
 const params=new URLSearchParams();for(const name of request.nextUrl.searchParams.keys()){if(!['propertyId','url'].includes(name)||request.nextUrl.searchParams.getAll(name).length!==1)return reply({error:'Invalid webmaster query.'},400);const value=request.nextUrl.searchParams.get(name)!;if(value.length>2048)return reply({error:'Query too long.'},400);params.set(name,value);}
 try{
  const signal=AbortSignal.any([request.signal,AbortSignal.timeout(20_000)]);
  const identity=await fetch(origin(process.env.BAZID_API_ORIGIN||'http://127.0.0.1:4000')+'/v1/bazid/me',{headers:{cookie:cookieName+'='+encodeURIComponent(cookie),accept:'application/json'},cache:'no-store',redirect:'error',signal});
  if(!identity.ok)return reply({error:'Your BazID session could not be verified.'},identity.status===401?401:503);
  const profile=JSON.parse(await text(identity.body,65536)),owner=profile.user?.id;if(typeof owner!=='string'||!/^[-A-Za-z0-9._:]{1,128}$/.test(owner))return reply({error:'Your BazID session could not be verified.'},401);
  let body:string|undefined;if(request.method==='POST'){body=await text(request.body,20000);let parsed;try{parsed=JSON.parse(body);}catch{return reply({error:'Valid JSON is required.'},400);}if(!parsed||typeof parsed!=='object'||Array.isArray(parsed)||Object.keys(parsed).some(field=>!['domain','propertyId','url','method','reason','evidence'].includes(field)))return reply({error:'Invalid webmaster request.'},400);}
  const upstream=await fetch(origin(process.env.BAZAARA_SEARCH_ENGINE_ORIGIN||'http://127.0.0.1:4030')+'/v1/webmaster/'+action+(params.size?'?'+params:''),{method:request.method,headers:{accept:'application/json','content-type':'application/json',authorization:'Bearer '+key,'x-bazaara-owner-id':owner},body,cache:'no-store',redirect:'error',signal});
  const result=await text(upstream.body,1_000_000);return new NextResponse(result,{status:upstream.status,headers:{...headers,'content-type':'application/json; charset=utf-8'}});
 }catch{return reply({error:'The webmaster service could not complete this request. Existing property and index data were preserved.'},503);}
}
async function route(request:NextRequest,{params}:{params:Promise<{action:string}>}){return handle(request,(await params).action);}
export const GET=route;
export const POST=route;
