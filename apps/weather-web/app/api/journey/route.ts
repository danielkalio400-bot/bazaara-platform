import {jsonBody,requestLimit,sameOrigin,privateHeaders} from '../../../lib/request-guard.mjs';
import {journeyForecast} from '../../../lib/journey.mjs';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function POST(request:Request){try{sameOrigin(request);requestLimit(request,process.env,90);const body=await jsonBody(request,8000);return Response.json(await journeyForecast(body.points),{headers:privateHeaders});}catch(e){const status=e&&typeof e==='object'&&'status'in e?Number(e.status):400;return Response.json({error:status===403?'Cross-site request rejected.':'Check the route checkpoints and forecast dates, then try again.'},{status,headers:privateHeaders});}}
