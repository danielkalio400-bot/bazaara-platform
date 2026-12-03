import { NextRequest, NextResponse } from 'next/server';
import { fetchService } from '../../../../../../packages/internet-ui/src/service-fetch.mjs';
const json=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
async function bounded(body:ReadableStream<Uint8Array>|null,max:number){if(!body)return '';const reader=body.getReader();let size=0;const chunks:Uint8Array[]=[];try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();throw Error('Too large');}chunks.push(value);}}finally{reader.releaseLock();}const all=new Uint8Array(size);let at=0;for(const c of chunks){all.set(c,at);at+=c.length;}return new TextDecoder('utf-8',{fatal:true}).decode(all);}
async function handle(request:NextRequest,context:{params:Promise<{operation:string}>}){
 const {operation}=await context.params;
 if(!['search','capabilities','routes','nearby','reverse'].includes(operation))return json({error:'Endpoint unavailable.'},404);
 if(operation==='routes'&&request.method!=='POST'||operation!=='routes'&&request.method!=='GET')return json({error:'Method not supported.'},405);
 if(request.method==='POST'){
  let expected='';try{const host=request.headers.get('host');if(host&&!/[\s,\/\\?#@]/.test(host))expected=new URL(request.nextUrl.protocol+'//'+host).origin;}catch{}
  if(!expected||request.headers.get('origin')!==expected||request.headers.get('sec-fetch-site')==='cross-site')return json({error:'Cross-site request rejected.'},403);
 }
 const params=request.nextUrl.searchParams;
 if([...params.keys()].some(k=>!['q','limit','lat','lon','radius','category','geocode'].includes(k)||params.getAll(k).length!==1)||params.toString().length>1600)return json({error:'Invalid map query.'},400);
 try{
  const origin=new URL(process.env.BMAP_API_ORIGIN||'http://127.0.0.1:4038');
  if(origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash||origin.protocol!=='https:'&&!(origin.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(origin.hostname)))throw Error('Invalid origin');
  const body=request.method==='POST'?await bounded(request.body,32768):undefined;
  const response=await fetchService(origin.origin,'/v1/'+operation+(params.size?'?'+params:''),{method:request.method,body,headers:{accept:'application/json',...(body?{'content-type':'application/json'}:{})},cache:'no-store',redirect:'error',signal:AbortSignal.any([request.signal,AbortSignal.timeout(15000)])});
  const text=await bounded(response.body,2000000);const data=JSON.parse(text);
  if(operation==='capabilities'&&response.ok&&(data.ok!==true||data.service!=='bmap-api'||typeof data.routing!=='boolean'))throw Error('Invalid BMap capability response');
  return new NextResponse(text,{status:response.status,headers:{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'}});
 }catch{return json({error:'BMap is not connected. Your journey can still be saved.'},503);}
}
export const GET=handle;
export const POST=handle;
