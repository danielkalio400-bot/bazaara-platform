// Only existing Operations UI routes are exposed. The Platform API remains the authority.
const routes:Record<string,string[]> = {"GET": ["/v1/admin/drive/drivers", "/v1/admin/drive/finance", "/v1/admin/drive/fuel-prices", "/v1/admin/drive/rides", "/v1/admin/food/commission-policies", "/v1/admin/food/issues", "/v1/admin/food/overview", "/v1/admin/food/promotions", "/v1/admin/food/restaurants", "/v1/admin/food/restaurants/:id/menu", "/v1/admin/food/reviews", "/v1/admin/payments/intents", "/v1/admin/pharmacy/merchants", "/v1/admin/risk/signals", "/v1/admin/shopping/orders/:id/context", "/v1/admin/shopping/orders/search", "/v1/admin/shopping/returns", "/v1/admin/support/cases", "/v1/admin/support/cases/:id", "/v1/admin/support/cases/:id/customer-contact-center", "/v1/admin/support/cases/:id/restaurant-contact-center", "/v1/grocery/pricing-policy", "/v1/operations/businesses", "/v1/operations/grocery", "/v1/operations/management/feedback", "/v1/operations/management/overview", "/v1/operations/management/reports", "/v1/operations/management/support-agents", "/v1/operations/mobility", "/v1/operations/pay", "/v1/operations/pay/ledger-transactions/:id"], "PATCH": ["/v1/admin/food/commission-policies/:id", "/v1/admin/food/issues/:id", "/v1/admin/food/menu-items/:id", "/v1/admin/food/promotions/:id", "/v1/admin/food/restaurants/:id", "/v1/admin/food/rules", "/v1/admin/grocery/pricing-policy", "/v1/admin/risk/signals/:id", "/v1/admin/shopping/shipments/:id/status", "/v1/operations/businesses/:id/verification", "/v1/operations/businesses/:id/verticals/:id/status", "/v1/operations/grocery/issues/:id/status", "/v1/operations/grocery/stores/:id/status"], "POST": ["/v1/admin/drive/drivers/:id/payout-to-wallet", "/v1/admin/drive/drivers/:id/reconcile-wallet", "/v1/admin/drive/fuel-prices", "/v1/admin/drive/fuel-prices/:id/approve", "/v1/admin/food/commission-policies", "/v1/admin/food/promotions", "/v1/admin/payments/intents/:id/refunds", "/v1/admin/risk/orders/:id/evaluate", "/v1/admin/shopping/cancellation-requests/:id/resolve", "/v1/admin/shopping/return-disputes/:id/resolve", "/v1/admin/support/cases/:id/food-ai/analyze", "/v1/admin/support/cases/:id/messages", "/v1/operations/business-settlements/:id/settle-to-pay", "/v1/operations/logistics/:id/requeue"]};
const shoppingRecovery = '/v1/operations/shopping/checkout-recovery';
routes.GET!.push(shoppingRecovery);
routes.POST!.push(shoppingRecovery+'/contact', shoppingRecovery+'/request');
const verificationQueue = "/v1/admin/drive/verification";
const driveWebsite = "/v1/admin/drive/website";
routes.GET!.push('/v1/admin/drive/recognition');
routes.POST!.push('/v1/admin/drive/recognition', '/v1/admin/drive/recognition/:id/decision', '/v1/admin/drive/recognition/nominations/:id/decision');
const driveSeasonal = "/v1/admin/drive/seasonal";
const seasonalAudio='/v1/admin/drive/seasonal-audio';
routes.GET!.push(driveSeasonal+'/programme',driveSeasonal+'/control',seasonalAudio,seasonalAudio+'/:id/preview');
routes.POST!.push(driveSeasonal+'/programme',driveSeasonal+'/control',seasonalAudio,seasonalAudio+'/:id/decision');
routes.GET!.push('/v1/admin/drive/campaigns','/v1/admin/drive/campaigns/:id/preview','/v1/admin/drive/campaigns/:id/engagement');
routes.POST!.push('/v1/admin/drive/campaigns','/v1/admin/drive/campaigns/:id/decision');
const pool='/v1/admin/drive/pool';
routes.GET!.push(pool,pool+'/:id',pool+'/matches/:id',pool+'/appeals/:id');
routes.POST!.push(...['','/:id/decision','/entries/:id/review','/appeals/:id/resolve','/:id/results','/:id/finalize','/:id/payout','/:id/unclaimed','/matches/:id/review'].map(p=>pool+p));
const driversDay='/v1/admin/drive/drivers-day';
routes.GET!.push(driversDay);
routes.POST!.push(...['','/:id/decision','/:id/nominees','/nominees/:id/decision','/nominees/:id/travel','/travel/:id/decision'].map(p=>driversDay+p));
const costumes='/v1/admin/drive/costumes';
routes.GET!.push(costumes+'/bookings/:id/evidence',costumes+'/bookings/:id/evidence/:id');
routes.POST!.push(costumes+'/bookings/:id/evidence',costumes+'/packages/:id/catalogue',costumes+'/stock/:id/threshold',costumes+'/reuse/:id',costumes+'/settlements',costumes+'/settlements/:id');
routes.GET!.push(...['purchases','fitments','transfers','returns','quarantine','recalls','reconciliation','forecast','reuse','settlements'].map(p=>costumes+'/'+p));
routes.POST!.push(...['purchases','purchases/:id','purchases/:id/discrepancies','purchases/:id/discrepancies/:id/resolve','purchases/:id/discrepancies/:id/returns','purchases/:id/discrepancies/:id/returns/:id','purchases/:id/credits','purchases/:id/credits/:id','fitments','fitments/:id','transfers','transfers/:id','returns/:id','quarantine/:id'].map(p=>costumes+'/'+p));
routes.GET!.push(driveSeasonal, '/v1/admin/drive/costumes');
routes.POST!.push(...['centres','packages','stock','slots','fund','bookings/:id/status','packages/:id/availability'].map(path => '/v1/admin/drive/costumes/' + path));
routes.POST!.push(driveSeasonal + "/approve", driveSeasonal + "/withdraw");
routes.GET!.push("/v1/drive/readiness", verificationQueue, `${verificationQueue}/:id/evidence/:id`, driveWebsite, `${driveWebsite}/:id/check`);
routes.GET!.push(`${verificationQueue}/:id/evidence-reviews`, "/v1/admin/drive/riders", "/v1/admin/drive/dispatch");
routes.GET!.push(`${verificationQueue}/:id/contact`);
routes.GET!.push("/v1/admin/drive/service-areas");
routes.PATCH!.push("/v1/admin/drive/drivers/:id");
routes.POST!.push(`${verificationQueue}/:id/review`, "/v1/admin/drive/vehicle-catalog", driveWebsite, `${driveWebsite}/:id/decision`);
routes.POST!.push(`${verificationQueue}/:id/evidence/:id/review`);
routes.POST!.push("/v1/admin/drive/service-areas");

async function boundedEvidence(response: Response): Promise<string | null> {
 const limit = 6 * 1024 * 1024;
 const reader = response.body?.getReader();
 if (!reader) return null;
 const decoder = new TextDecoder();
 let bytes = 0;
 let content = "";
 while (true) {
  const { done, value } = await reader.read();
  if (done) return content + decoder.decode();
  bytes += value.byteLength;
  if (bytes > limit) {
   await reader.cancel();
   return null;
  }
  content += decoder.decode(value, { stream: true });
 }
}

export function specialistPath(parts:string[],method:string):string|null {
 if(parts.some(p=>!p||p.length>180||!(/^[A-Za-z0-9_:-]+(?:[.][A-Za-z0-9_:-]+)*$/).test(p)))return null;
 const path='/'+parts.join('/');
 return routes[method]?.some(pattern=>{const expected=pattern.slice(1).split('/');return expected.length===parts.length&&expected.every((p,i)=>p===':id'||p===parts[i]);})?path:null;
}
export async function forwardSpecialist(request:Request,parts:string[],fetcher:typeof fetch=fetch){
 const fail=(status:number,message:string)=>Response.json({error:{message}},{status,headers:{'cache-control':'no-store'}});
 const path=specialistPath(parts,request.method);if(!path)return fail(404,'Unknown Operations action.');
 const evidence=path.startsWith(verificationQueue+'/')&&parts[5]==='evidence';
 const costumeEvidence=path.startsWith(costumes+'/bookings/')&&path.includes('/evidence');
 const audioPreview=path.startsWith(seasonalAudio+'/')&&path.endsWith('/preview');
 const verification=path===verificationQueue||path.startsWith(verificationQueue+'/')||path==='/v1/admin/drive/vehicle-catalog';
 if(!request.headers.get('cookie'))return fail(401,'Sign in with an authorised employee account.');
 if(request.method!=='GET'){
  const url=new URL(request.url);const host=request.headers.get('host');
  let expected=process.env.CONSOLE_ORIGIN||url.origin;
  if(!process.env.CONSOLE_ORIGIN&&['localhost','127.0.0.1','[::1]'].includes(url.hostname)&&host){try{const actual=new URL(url.protocol+'//'+host);if(['localhost','127.0.0.1','[::1]'].includes(actual.hostname))expected=actual.origin;}catch{}}
  if(request.headers.get('origin')!==expected)return fail(403,'The request origin was rejected.');
 }
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),verification||costumeEvidence?25000:12000);
 try{
  const origin=new URL(process.env.PLATFORM_API_ORIGIN||process.env.NEXT_PUBLIC_API_BASE_URL||'http://127.0.0.1:4000');
  if(!['http:','https:'].includes(origin.protocol)||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash)return fail(503,'Check the Platform API origin configuration.');
  const url=new URL(path,origin),source=new URL(request.url);
  const filters = path===driversDay?['market','year']:path===costumes+'/reconciliation'?['cursor','limit']:path==='/v1/admin/drive/campaigns'?['market']:path===driveSeasonal+'/programme'?['market','year']:path===driveSeasonal+'/control'?['market']:path===seasonalAudio?['market','event']:audioPreview?[]:path===driveSeasonal ? ['market','localDate'] : path===driveWebsite ? ['market','section'] : path==='/v1/admin/drive/service-areas' ? ['market'] : path===verificationQueue ? ['userId'] : verification ? [] : ['q','status','rideId','limit','appId','category','channel','priority','unassigned','severity','days','action'];
  if(source.search.length>4000)return fail(400,'Filters are too long.');for(const key of filters){for(const value of source.searchParams.getAll(key)){if(value.length>500)return fail(400,'Filter is too long.');url.searchParams.append(key,value);}}
  const headers=new Headers({cookie:request.headers.get('cookie')!,'x-request-id':crypto.randomUUID()});
  for(const key of ['content-type','idempotency-key','origin']){const v=request.headers.get(key);if(v)headers.set(key,v);}
  let body:string|undefined;
  if(request.method!=='GET'){const limit=path===seasonalAudio||costumeEvidence?3*1024*1024:65536;if(Number(request.headers.get('content-length'))>limit)return fail(413,'Request is too large.');body=await request.text();if(new TextEncoder().encode(body).length>limit)return fail(413,'Request is too large.');try{const v=JSON.parse(body);if(!v||typeof v!=='object'||Array.isArray(v))throw 0;}catch{return fail(400,'A JSON object is required.');}}
  const response=await fetcher(url,{method:request.method,headers,body,signal:AbortSignal.any([request.signal,controller.signal]),cache:'no-store',redirect:'error'});
  if(response.status===204)return new Response(null,{status:204});
  if(response.status>=500)return fail(503,'The Platform API could not complete this request. Check the service and retry.');
  if(!response.ok){
   if ((verification || path.startsWith('/v1/admin/drive/campaigns') || path.startsWith(driveWebsite) || path.startsWith(driveSeasonal)) && [400, 404, 409].includes(response.status)) {
    const rejected = await response.json().catch(() => null);
    const detail = rejected?.error;
    if (['BAD_REQUEST', 'NOT_FOUND', 'CONFLICT', 'IDEMPOTENCY_CONFLICT', 'VALIDATION_ERROR'].includes(detail?.code)
      && typeof detail.message === 'string' && detail.message.length <= 500) {
     return fail(response.status, detail.message);
    }
   }
   return fail(response.status,response.status===401?'Employee sign-in is required.':response.status===403?'Your employee role does not allow this action.':response.status===409?'The record changed or this action is no longer allowed. Refresh before retrying.':'The service rejected this request. Review the values and refresh.');
  }
  const text=evidence||audioPreview||costumeEvidence?await boundedEvidence(response):await response.text();
  if(text===null||(!evidence&&!audioPreview&&!costumeEvidence&&text.length>2000000))return fail(502,evidence?'This evidence file is too large to open. Request a new upload.':'Response is too large. Narrow the filters.');
  try{return Response.json(JSON.parse(text),{status:response.status,headers:{'cache-control':'no-store'}});}catch{return fail(502,'The Platform API returned an unreadable response.');}
 }catch{return fail(503,'The Platform API cannot be reached. Check the API server and retry.');}finally{clearTimeout(timer);}
}
