import {providerConfiguration,validateServiceRequest,sameOrigin,consumeRateLimit,boundedBody} from './service.mjs';
import {getIdentity} from '../../../../apps/workspace-web/lib/identity';
export const runtime='nodejs';export const dynamic='force-dynamic';
const headers={'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff'};
const error=(message:string,status:number)=>Response.json({message},{status,headers});
export async function POST(request:Request){
 if(!sameOrigin(request,process.env.BAZAARA_PUBLIC_ORIGIN))return error('Invalid request origin.',403);
 let input:ReturnType<typeof validateServiceRequest>;
 try{const text=await boundedBody(request,26000);input=validateServiceRequest(JSON.parse(text));}catch{return error('Invalid or oversized service request.',400)}
 const provider=providerConfiguration(process.env)[input.service];
 if(!provider?.configured||!provider.url)return error('This service is not connected. Your saved local tools remain available.',503);
 const privateService=['nova','translate','lens','voice','booking'].includes(input.service);const identity=privateService?await getIdentity():null;
 if(privateService&&identity?.status!=='signed-in')return error('Sign in to use this connected service.',401);
 const key=identity?.status==='signed-in'?identity.user.id:'public:'+input.service;
 if(!consumeRateLimit(key))return error('Too many requests. Try again shortly.',429);
 try{const response=await fetch(provider.url,{method:'POST',headers:{'Content-Type':'application/json',accept:'application/json',...(provider.token?{Authorization:'Bearer '+provider.token}:{})},body:JSON.stringify({version:1,operation:input.operation,input:input.input,...(identity?.status==='signed-in'?{subject:identity.user.id}:{})}),cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(15000)});
 if(!response.ok)return error(response.status===429?'The provider is busy. Try again later.':'The provider could not complete this request.',response.status===429?429:502);
 const text=await boundedBody(response,2_000_000);const payload:unknown=JSON.parse(text);
 if(!payload||typeof payload!=='object'||Array.isArray(payload)||!('data' in payload))return error('The provider returned an unsupported response.',502);
 const p=payload as {data:unknown;source?:unknown;observedAt?:unknown};
 return Response.json({data:p.data,source:typeof p.source==='string'?p.source:null,observedAt:typeof p.observedAt==='string'?p.observedAt:null,retrievedAt:new Date().toISOString()},{headers});
 }catch{return error('The service is unavailable or timed out. Try again.',502)}
}
