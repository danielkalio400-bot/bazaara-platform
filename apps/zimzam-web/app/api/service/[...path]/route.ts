import {NextRequest,NextResponse} from 'next/server';
import {createHash,createHmac,randomUUID} from 'node:crypto';
const PRODUCT='zimzam',API=process.env.ZIMZAM_API_ORIGIN||'http://127.0.0.1:4059',PLATFORM=process.env.PLATFORM_API_ORIGIN||'http://127.0.0.1:4000';
const WEB=process.env.ZIMZAM_WEB_ORIGIN||'http://localhost:3059',SECRET=process.env.ZIMZAM_INTERNAL_SECRET;
export const runtime='nodejs';
async function relay(r:NextRequest,ctx:{params:Promise<{path:string[]}>},method:string){
 const {path}=await ctx.params;const route=path.join('/');
 if(!['state','action'].includes(route)&&!/^media\/[a-f0-9-]{36}$/.test(route))return NextResponse.json({message:'Not found.'},{status:404});
 const allowed=new Set([new URL(WEB).origin,'http://127.0.0.1:3059']);
 if(method!=='GET'&&(!r.headers.get('origin')||!allowed.has(r.headers.get('origin')!)))return NextResponse.json({message:'Origin rejected.'},{status:403});
 if(r.headers.get('sec-fetch-site')==='cross-site')return NextResponse.json({message:'Cross-site request rejected.'},{status:403});
 if(!SECRET||SECRET.length<32)return NextResponse.json({message:'ZimZam service connection needs configuration.'},{status:503});
 const cookie=r.headers.get('cookie');if(!cookie)return NextResponse.json({message:'Sign in with BazID to continue.'},{status:401});
 let id:string;try{const verified=await fetch(PLATFORM+'/v1/bazid/me',{headers:{cookie,accept:'application/json'},cache:'no-store',signal:AbortSignal.timeout(7000)});if(!verified.ok)return NextResponse.json({message:'Sign in with BazID to continue.'},{status:401});const account=await verified.json();if(typeof account?.user?.id!=='string')throw new Error();id=account.user.id;}catch{return NextResponse.json({message:'BazID verification is unavailable.'},{status:502})}
 let body='';if(method!=='GET'){const reader=r.body?.getReader();if(reader){let bytes=0;const parts:Uint8Array[]=[];while(true){const v=await reader.read();if(v.done)break;bytes+=v.value.byteLength;if(bytes>29000000){await reader.cancel();return NextResponse.json({message:'Request too large.'},{status:413})}parts.push(v.value)}body=Buffer.concat(parts).toString('utf8')}}
 const backendPath='/v1/'+route;const claims=Buffer.from(JSON.stringify({aud:PRODUCT+'-unified-2026',sub:id,method,path:backendPath,hash:createHash('sha256').update(body).digest('hex'),nonce:randomUUID(),exp:Math.floor(Date.now()/1000)+20})).toString('base64url');
 const signature=createHmac('sha256',SECRET).update(claims).digest('base64url');
 try{const headers:Record<string,string>={'x-bazaara-identity':claims+'.'+signature};if(method!=='GET')headers['content-type']='application/json';if(r.headers.get('range'))headers.range=r.headers.get('range')!;const out=await fetch(API+backendPath,{method,headers,body:method!=='GET'?body:undefined,cache:'no-store',signal:AbortSignal.timeout(30000)});
 const responseHeaders:Record<string,string>={'content-type':out.headers.get('content-type')||'application/json','cache-control':'private, no-store','x-content-type-options':'nosniff'};for(const name of ['content-length','content-range','accept-ranges'])if(out.headers.get(name))responseHeaders[name]=out.headers.get(name)!;return new NextResponse(out.body,{status:out.status,headers:responseHeaders});
 }catch{return NextResponse.json({message:'ZimZam service unavailable. Check the service terminal.'},{status:502})}
}
export function GET(r:NextRequest,ctx:{params:Promise<{path:string[]}>}){return relay(r,ctx,'GET')}
export function POST(r:NextRequest,ctx:{params:Promise<{path:string[]}>}){return relay(r,ctx,'POST')}

