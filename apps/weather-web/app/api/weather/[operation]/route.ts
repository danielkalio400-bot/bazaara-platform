import {weatherRequest} from '../../../../lib/provider.mjs';
import {EXTRA_OPERATIONS,extraRequest,serviceStatus} from '../../../../lib/services.mjs';
import {requestLimit} from '../../../../lib/request-guard.mjs';
export const runtime='nodejs';
export async function GET(request:Request,{params}:{params:Promise<{operation:string}>}){
 const {operation}=await params;if(!['forecast','air','search','cities','status',...EXTRA_OPERATIONS].includes(operation))return Response.json({error:'Endpoint unavailable.'},{status:404});
 try{requestLimit(request);if(operation==='status')return Response.json(serviceStatus(),{headers:{'cache-control':'no-store'}});const data=EXTRA_OPERATIONS.includes(operation)?await extraRequest(operation,new URL(request.url).searchParams):await weatherRequest(operation,new URL(request.url).searchParams);return Response.json(data,{headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});}
 catch(error){const message=error instanceof Error?error.message:'';const invalid=/^(Enter |Choose |Invalid [Ww]eather|Invalid Weather request)/.test(message),status=error&&typeof error==='object'&&'status'in error?Number(error.status):invalid?400:503;return Response.json({error:invalid||status===429?message:'Weather data is unavailable or this service needs configuration. Check Connections and try again.'},{status,headers:{'cache-control':'no-store'}});}
}
