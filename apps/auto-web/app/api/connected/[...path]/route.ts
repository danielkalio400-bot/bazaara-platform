import {NextRequest} from 'next/server';
import {createHmac} from 'node:crypto';
export const runtime='nodejs';
const json=(error:string,status:number)=>Response.json({error},{status,headers:{'cache-control':'private, no-store'}});
async function bounded(stream:ReadableStream<Uint8Array>|null,max:number){const chunks:Uint8Array[]=[];let size=0;if(stream){const r=stream.getReader();try{for(;;){const {done,value}=await r.read();if(done)break;size+=value.length;if(size>max){await r.cancel();throw Error('size');}chunks.push(value);}}finally{r.releaseLock();}}return Buffer.concat(chunks);}
async function handle(req:NextRequest,ctx:{params:Promise<{path:string[]}>}){
 const {path}=await ctx.params,p=path.join('/'),method=req.method;
 const auto=/^ecosystem\/(permissions|trips|weather|status)$/.test(p)||/^app-links\/(btune|bchat)$/.test(p)||/^media\/btune(?:\/command)?$/.test(p)||/^(session|records|shares|tracks|files|scan|reminders|notifications|push|traffic|traffic-routes|offline-packs)$/.test(p)||/^files\/[a-f0-9-]{36}$/.test(p);
 const platform=p==='btune/tracks'&&method==='GET'||p==='contacts'&&['GET','POST','PUT'].includes(method);
 if(!auto&&!platform)return json('Endpoint unavailable.',404);
 const params=req.nextUrl.searchParams;if([...params.keys()].some(k=>!['journey','after','before','limit'].includes(k)||params.getAll(k).length!==1)||params.toString().length>500)return json('Invalid query.',400);
 let expected='';try{const host=req.headers.get('host');if(host&&!/[\s,\/\\?#@]/.test(host))expected=new URL(req.nextUrl.protocol+'//'+host).origin;}catch{}
 if(!['GET','HEAD'].includes(method)&&(!expected||req.headers.get('origin')!==expected||req.headers.get('sec-fetch-site')==='cross-site'))return json('Cross-site request rejected.',403);
 try{const base=new URL(auto?(process.env.AUTO_API_ORIGIN||'http://127.0.0.1:4056'):(process.env.PLATFORM_API_ORIGIN||'http://127.0.0.1:4000'));if(base.username||base.password||base.pathname!=='/'||base.search||base.hash||base.protocol!=='https:'&&!(base.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(base.hostname)))throw Error();
 if(platform){const expectedAccount=req.headers.get('x-auto-account');if(!expectedAccount)return json('Verify your BazID account in Auto first.',401);const auth=await fetch(base.origin+'/v1/bazid/me',{headers:{cookie:req.headers.get('cookie')||''},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000)});if(!auth.ok)return json('Your BazID session could not be verified.',auth.status===401?401:503);const identity=JSON.parse((await bounded(auth.body,32768)).toString());if(identity.user?.id!==expectedAccount)return json('The signed-in account changed. Refresh Auto.',401);}
 let upstream=auto?'/v1/'+p:'/v1/baztune/tracks';
 let identityHeader:Record<string,string>={};
 if(p==='contacts'){const secret=process.env.CONTACTS_INTERNAL_SECRET||'';if(secret.length<32)return json('Configure the Contacts service secret on the Auto server to synchronize contacts.',503);upstream='/v1/items';const identity=Buffer.from(JSON.stringify({aud:'bazaara-contacts-v1',sub:req.headers.get('x-auto-account'),method,path:upstream,exp:Math.floor(Date.now()/1000)+20})).toString('base64url');identityHeader={'x-bazaara-identity':identity+'.'+createHmac('sha256',secret).update(identity).digest('base64url')};}
 const binary=method==='PUT'&&/^files\//.test(p),body=['GET','HEAD'].includes(method)?undefined:await bounded(req.body,binary?100*1024**2:3100000);
 const target=p==='contacts'?new URL(process.env.CONTACTS_API_ORIGIN||'http://127.0.0.1:4029'):base;if(target.username||target.password||target.pathname!=='/'||target.search||target.hash||target.protocol!=='https:'&&!(target.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(target.hostname)))throw Error();
 const response=await fetch(target.origin+upstream+(params.size?'?'+params:''),{method,body,headers:{accept:'application/json',...identityHeader,...(req.headers.get('range')?{range:req.headers.get('range')!}:{}),...(req.headers.get('cookie')?{cookie:req.headers.get('cookie')!}:{}),...(req.headers.get('x-auto-account')?{'x-auto-account':req.headers.get('x-auto-account')!}:{}),...(body?{'content-type':req.headers.get('content-type')||'application/json',origin:auto?(process.env.AUTO_APP_ORIGIN||expected):expected}:{})},cache:'no-store',redirect:'error',signal:AbortSignal.any([req.signal,AbortSignal.timeout(binary?120000:40000)])});
 const headers:Record<string,string>={'cache-control':'private, no-store','x-content-type-options':'nosniff','content-type':response.headers.get('content-type')||'application/json'};const disp=response.headers.get('content-disposition');if(disp)headers['content-disposition']=disp;for(const h of ['accept-ranges','content-range','content-length']){const v=response.headers.get(h);if(v&&/^files\//.test(p)&&method==='GET')headers[h]=v;}
 // Private files stream through this origin and are never written to the service worker cache.
 if(/^files\//.test(p)&&method==='GET')return new Response(response.body,{status:response.status,headers});
 return new Response(await bounded(response.body,p==='offline-packs'?30000000:4000000),{status:response.status,headers});
 }catch{return json('Auto’s connected service is unavailable. Your local changes are preserved.',503);}
}
export const GET=handle;export const POST=handle;export const PUT=handle;export const DELETE=handle;
