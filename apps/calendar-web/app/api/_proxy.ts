import {NextRequest,NextResponse} from 'next/server';
import {createHmac} from 'node:crypto';
const PLATFORM=process.env.PLATFORM_API_ORIGIN||'http://127.0.0.1:4000';
const API=process.env.CALENDAR_API_ORIGIN||'http://127.0.0.1:4028';
const WEB=process.env.CALENDAR_WEB_ORIGIN||'http://localhost:3028';
const SECRET=process.env.CALENDAR_INTERNAL_SECRET||'';
function reply(message:string,status:number){return NextResponse.json({message,error:message},{status,headers:{'cache-control':'private, no-store'}});}
function serviceOrigin(value:string){const url=new URL(value),loopback=['localhost','127.0.0.1','[::1]'].includes(url.hostname);if(url.username||url.password||url.pathname!=='/'||url.search||url.hash||(url.protocol!=='https:'&&!(url.protocol==='http:'&&loopback)))throw new Error('Invalid service origin.');return url.origin;}
async function boundedText(source:Request|Response,limit:number){const declared=source.headers.get('content-length');if(declared&&(!/^\d+$/.test(declared)||Number(declared)>limit))throw new Error('Response or request is too large.');if(!source.body)return '';const reader=source.body.getReader(),chunks:Uint8Array[]=[];let bytes=0,timedOut=false;const timer=setTimeout(()=>{timedOut=true;void reader.cancel();},20000);try{while(true){const {done,value}=await reader.read();if(timedOut)throw new Error('Body read timed out.');if(done)break;bytes+=value.byteLength;if(bytes>limit){await reader.cancel();throw new Error('Body is too large.');}chunks.push(value);}return Buffer.concat(chunks.map(x=>Buffer.from(x)),bytes).toString('utf8');}finally{clearTimeout(timer);reader.releaseLock();}}
export async function relay(req:NextRequest,path:string){
 const method=req.method;
 if(!/^(GET|POST|PUT|DELETE)$/.test(method))return reply('Method not allowed.',405);
 let platform:string,api:string,web:string;try{platform=serviceOrigin(PLATFORM);api=serviceOrigin(API);web=serviceOrigin(WEB);}catch{return reply('Configure credential-free HTTPS or loopback service origins.',503);}
 if(method!=='GET'){const origin=req.headers.get('origin');const allowed=[web,...(new URL(web).hostname==='localhost'?[web.replace('localhost','127.0.0.1')]:[])];if(!origin||!allowed.includes(origin))return reply('Origin rejected.',403);}
 if(!SECRET||SECRET.length<32)return reply('Configure a server service secret of at least 32 characters.',503);
 if(!req.headers.get('cookie'))return reply('Sign in with BazID to open your private calendar.',401);
 let body:string|undefined;if(method!=='GET'&&method!=='DELETE'){try{body=await boundedText(req,1100000);}catch{return reply('Request body is too large or incomplete.',413);}}
 let user:string;try{const me=await fetch(platform+'/v1/bazid/me',{headers:{cookie:req.headers.get('cookie')!,accept:'application/json'},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)});if(!me.ok){await me.body?.cancel();return reply('Sign in with BazID to continue.',me.status===401?401:502);}const data=JSON.parse(await boundedText(me,65536));user=data.user?.id;if(typeof user!=='string'||!user||user.length>200)return reply('Identity response is invalid.',502);}catch{return reply('BazID is unavailable. Your draft is preserved.',502);}
 const encoded=Buffer.from(JSON.stringify({aud:'bazaara-calendar-v1',sub:user,method,path,exp:Math.floor(Date.now()/1000)+20})).toString('base64url');
 const headers={'content-type':'application/json','x-bazaara-identity':encoded+'.'+createHmac('sha256',SECRET).update(encoded).digest('base64url')};
 try{const out=await fetch(api+path+req.nextUrl.search,{method,headers,body,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000)});return new NextResponse(await boundedText(out,16*1024*1024),{status:out.status,headers:{'content-type':out.headers.get('content-type')||'application/json','cache-control':'private, no-store','x-content-type-options':'nosniff'}});}catch{return reply('calendar service unavailable. Your draft is preserved.',502);}
}
