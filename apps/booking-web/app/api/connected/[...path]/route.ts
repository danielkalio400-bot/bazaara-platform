import {NextRequest} from 'next/server';
import {travelProxy} from '../../../../../../packages/travel-ui/src/proxy';
export const runtime='nodejs';
const json=(error:string,status:number)=>Response.json({error},{status,headers:{'cache-control':'private, no-store'}});
async function bounded(stream:ReadableStream<Uint8Array>|null,max:number){
  if(!stream)return Buffer.alloc(0);
  const reader=stream.getReader(),chunks:Uint8Array[]=[];let size=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();throw Error('size');}chunks.push(value);}}finally{reader.releaseLock();}
  return Buffer.concat(chunks);
}
async function handle(req:NextRequest,ctx:{params:Promise<{path:string[]}>}){
  const p=(await ctx.params).path.join('/'),method=req.method;
  if(p.startsWith('travel/'))return travelProxy(req,p.slice(7));
  const allowed:Record<string,string[]>={session:['GET'],records:['GET','PUT'],reminders:['GET','POST','DELETE'],notifications:['PATCH'],push:['GET','POST','DELETE']};
  if(!Object.hasOwn(allowed,p)||!allowed[p].includes(method))return json('Endpoint unavailable.',404);
  if(req.nextUrl.search)return json('Query parameters are not supported.',400);
  let origin='';try{const host=req.headers.get('host');if(host&&!/[\s,\/\\?#@]/.test(host))origin=new URL(req.nextUrl.protocol+'//'+host).origin;}catch{}
  if(method!=='GET'&&(!origin||req.headers.get('origin')!==origin||req.headers.get('sec-fetch-site')==='cross-site'))return json('Cross-site request rejected.',403);
  try{
    const base=new URL(process.env.BOOKING_API_ORIGIN||'http://127.0.0.1:4072');
    if(base.username||base.password||base.pathname!=='/'||base.search||base.hash||base.protocol!=='https:'&&!(base.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(base.hostname)))throw Error('configuration');
    const body=method==='GET'?undefined:await bounded(req.body,p==='records'?2_900_000:10000);
    const result=await fetch(base.origin+'/v1/'+p,{method,body,cache:'no-store',redirect:'error',signal:AbortSignal.any([req.signal,AbortSignal.timeout(10000)]),headers:{accept:'application/json',cookie:req.headers.get('cookie')||'',...(req.headers.get('x-booking-account')?{'x-booking-account':req.headers.get('x-booking-account')!}:{}),...(body?{'content-type':'application/json',origin:process.env.BOOKING_APP_ORIGIN||origin}:{})}});
    return new Response(await bounded(result.body,3_000_000),{status:result.status,headers:{'content-type':'application/json','cache-control':'private, no-store','x-content-type-options':'nosniff'}});
  }catch(e){
    if(e instanceof Error&&e.message==='size')return json('The request exceeds Booking’s size limit.',413);
    // A disconnected account service must not stop local travel planning.
    if(p==='session')return Response.json({user:null,unavailable:true,message:'Booking’s account service is unavailable. Your device records remain available.'},{headers:{'cache-control':'private, no-store'}});
    return json('Booking’s account service is unavailable. Your local changes are preserved.',503);
  }
}
export const GET=handle;export const PUT=handle;export const POST=handle;export const PATCH=handle;export const DELETE=handle;
