/** Same-origin Bazaara app adapter. Cookies stay server-side and never enter messages or URLs. */
export async function connectionProxy(request,app){
 const url=new URL(request.url),method=request.method;
 const part=url.pathname.split('/api/auto-connection/')[1]||'';
 const allowed=part==='session'&&method==='GET'||part==='link'&&['GET','PUT'].includes(method)||app==='btune'&&part==='media'&&method==='POST';
 const reply=(error,status)=>Response.json({error},{status,headers:{'cache-control':'private, no-store'}});
 if(!allowed||url.search)return reply('Endpoint unavailable.',404);
 let ownOrigin='';try{ownOrigin=new URL(url.protocol+'//'+(request.headers.get('host')||url.host)).origin;}catch{}
 if(method!=='GET'&&(!ownOrigin||request.headers.get('origin')!==ownOrigin||request.headers.get('sec-fetch-site')==='cross-site'))return reply('Cross-site request rejected.',403);
 try{
  const target=new URL(process.env.AUTO_API_ORIGIN||'http://127.0.0.1:4056');
  if(target.username||target.password||target.pathname!=='/'||target.search||target.hash||target.protocol!=='https:'&&!(target.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(target.hostname)))throw Error();
  let body;
  if(method!=='GET'){if(!request.headers.get('content-type')?.startsWith('application/json'))return reply('Use JSON.',415);const reader=request.body?.getReader();let size=0;const chunks=[];if(reader)try{for(;;){const value=await reader.read();if(value.done)break;size+=value.value.length;if(size>8000){await reader.cancel();return reply('Request is too large.',413);}chunks.push(value.value);}}finally{reader.releaseLock();}body=Buffer.concat(chunks).toString();}
  const path=part==='session'?'/v1/session':part==='link'?'/v1/app-links/'+app:'/v1/media/btune';
  const response=await fetch(target.origin+path,{method,headers:{accept:'application/json',cookie:request.headers.get('cookie')||'',...(request.headers.get('x-auto-account')?{'x-auto-account':request.headers.get('x-auto-account')}:{}),...(body!==undefined?{'content-type':'application/json',origin:process.env.AUTO_APP_ORIGIN||'http://localhost:3056'}:{})},body,cache:'no-store',redirect:'error',signal:AbortSignal.any([request.signal,AbortSignal.timeout(12000)])});
  const chunks=[];let count=0;const reader=response.body?.getReader();if(reader)try{for(;;){const item=await reader.read();if(item.done)break;count+=item.value.length;if(count>32000){await reader.cancel();throw Error();}chunks.push(item.value);}}finally{reader.releaseLock();}
  return new Response(Buffer.concat(chunks),{status:response.status,headers:{'content-type':'application/json','cache-control':'private, no-store','x-content-type-options':'nosniff'}});
 }catch{return reply('The account connection service is unavailable. Saved approvals are retained.',503);}
}
