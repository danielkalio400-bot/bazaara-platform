const json = (data:unknown,status=200)=>Response.json(data,{status,headers:{'cache-control':'no-store'}});
const failure = (status:number,message:string,code?:string)=>json({error:{message,...(code?{code}:{})}},status);
const adminReads = new Set(['session','dashboard','applications','divisions','finance','settlements','transactions','refunds','operations','analytics','monitoring','reviews','staff','roles','permissions','audit-logs','feature-flags','appearance','connections','remote-config','seasonal','security','notifications','regions','emergency','revenue']);
const adminRecords = new Set(['support/knowledge','food-commission-reviews','website','announcements','media','development','deployments','policies','staff/access-requests','monitoring/incidents']);
function adminTarget(parts:string[], method:string):string|null {
 const key=parts.join('/');
 if(key==='drive/policies'&&['GET','POST'].includes(method))return '/v1/admin/'+key;
 if(parts[0]==='drive'&&parts[1]==='policies'&&parts.length===4&&parts[3]==='approve'&&method==='POST')return '/v1/admin/'+key;
 if(method==='GET'&&key==='food/commission-policies')return '/v1/admin/'+key;
 if(parts[0]==='service-policies'&&((parts.length===2&&method==='GET')||(parts.length===3&&parts[2]==='requests'&&method==='POST')))return '/v1/admin/'+key;
 if(method==='GET'&&adminReads.has(key))return '/v1/admin/'+key;
 const transition=parts.at(-1)==='transition';
 const group=parts.slice(0,transition?-2:-1).join('/');
 const recordId=parts.at(transition?-2:-1);
 const detail=recordId&&/^[a-f0-9-]{36}$/i.test(recordId);
 if(adminRecords.has(key)&&['GET','POST'].includes(method))return '/v1/admin/'+key;
 if(detail&&adminRecords.has(group)&&(transition?method==='POST':['GET','PUT'].includes(method)))return '/v1/admin/'+key;
 if(detail&&group==='reviews'&&(transition?method==='POST':method==='GET'))return '/v1/admin/'+key;
 return null;
}
const token = (s:string)=>/^[A-Za-z0-9_:-][A-Za-z0-9._:-]{0,179}$/.test(s)&&!s.includes('..');
function consoleOrigin(request:Request):string {
 if(process.env.CONSOLE_ORIGIN)return process.env.CONSOLE_ORIGIN;
 const url=new URL(request.url);
 // NextURL canonicalizes loopback URLs to localhost. Keep the actual local Host
 // for an exact same-origin check, rather than allowing cross-origin aliases.
 const local=(host:string)=>['localhost','127.0.0.1','[::1]'].includes(host);
 const host=request.headers.get('host');
 if(local(url.hostname)&&host){try{const actual=new URL(`${url.protocol}//${host}`);if(local(actual.hostname)&&actual.pathname==='/'&&!actual.username&&!actual.password&&!actual.search&&!actual.hash)return actual.origin;}catch{}}
 return url.origin;
}
export function targetPath(parts:string[],method:string):string|null {
 if(parts.some(p=>!token(p)))return null;
 if(parts[0]==='admin')return adminTarget(parts.slice(1),method);
 const key=parts.join('/');
 if(key==='support-overview'&&method==='GET')return '/v1/operations/support/overview';
 if(key==='support-email'&&method==='GET')return '/v1/admin/support/email';
 if(key==='support-email-intake'&&method==='GET')return '/v1/operations/support/email/intake';
 if(parts[0]==='support-email-intake'&&((parts.length===2&&method==='GET')||(parts.length===3&&parts[2]==='file'&&method==='POST')))return '/v1/operations/support/email/intake/'+parts.slice(1).join('/');
 if(key==='lilly-evaluate'&&method==='POST')return '/v1/lilly/evaluate';
 if(parts[0]==='drive-offer-appeals'&&parts.length===2){
  if(method==='POST')return '/v1/operations/support/appeals/'+parts[1]+'/review';
  if(method==='GET')return '/v1/operations/support/appeals/'+parts[1]+'/restriction';
 }
 if(key==='lilly-status'&&method==='GET')return '/v1/ai/status';
 const reads:Record<string,string>={'drive-governance':'/v1/admin/drive/verification/governance',session:'/v1/bazid/me',overview:'/v1/operations/management/overview',platform:'/v1/operations/platform-overview',reports:'/v1/operations/management/reports','market-report':'/v1/operations/management/market-report','revenue-scenario':'/v1/operations/management/revenue-scenario',finance:'/v1/operations/pay',businesses:'/v1/operations/businesses',access:'/v1/operations/access',users:'/v1/operations/management/users',audit:'/v1/operations/management/audit',flags:'/v1/platform/feature-flags',agents:'/v1/operations/management/support-agents',cases:'/v1/admin/support/cases'};
 if(method==='GET'&&reads[key])return reads[key];
 if(parts[0]==='cases'&&parts.length===2&&['GET','PATCH'].includes(method))return `/v1/admin/support/cases/${parts[1]}`;
 if(parts[0]==='cases'&&parts.length===3&&parts[2]==='messages'&&method==='POST')return `/v1/admin/support/cases/${parts[1]}/messages`;
 if(parts[0]==='roles'&&parts.length===2&&method==='POST')return `/v1/operations/access/${parts[1]}/roles`;
 if(parts[0]==='roles'&&parts.length===3&&method==='DELETE')return `/v1/operations/access/${parts[1]}/roles/${parts[2]}`;
 if(parts[0]==='appearance'&&parts.length===3&&['GET','PUT'].includes(method))return `/v1/admin/appearance/${parts[1]}/${parts[2]}`;
 if(key==='workspace/records'&&['GET','POST'].includes(method))return '/v1/admin/workspace/records';
 if(['workspace/queue','workspace/monitoring','workspace/commissions','workspace/operations','workspace/analytics','workspace/identity'].includes(key)&&method==='GET')return '/v1/admin/'+key;
 if(parts[0]==='workspace'&&parts[1]==='records'&&parts.length===3&&['GET','PUT'].includes(method))return '/v1/admin/'+key;
 if(parts[0]==='workspace'&&parts[1]==='records'&&parts.length===4&&parts[3]==='transition'&&method==='POST')return '/v1/admin/'+key;
 if(parts[0]==='workspace'&&parts[1]==='records'&&parts[3]==='release-runs'){
  if(parts.length===4&&['GET','POST'].includes(method))return '/v1/admin/'+key;
  if(parts.length===6&&parts[5]==='refresh'&&method==='POST')return '/v1/admin/'+key;
 }
 if(parts[0]==='flags'&&parts.length===2&&method==='PATCH')return `/v1/platform/feature-flags/${parts[1]}`;
 if(key==='finance/monnify-collections'&&method==='GET')return '/v1/admin/payments/monnify-collections';
 if(parts[0]==='finance'&&parts[1]==='monnify-collections'&&parts.length===5&&parts[4]==='reconcile'&&method==='POST')
  return '/v1/admin/payments/monnify-collections/'+parts[2]+'/'+parts[3]+'/reconcile';
 if(key==='drive-offer-policy'&&['GET','PUT'].includes(method))return '/v1/admin/drive/offer-policy';
 if(key==='drive-offer-policy/requests'&&method==='POST')return '/v1/admin/drive/offer-policy/requests';
 if(parts[0]==='drive-offer-policy'&&parts.length===3&&parts[2]==='restore'&&method==='POST')return `/v1/admin/drive/offer-policy/${parts[1]}/restore`;
 return null;
}
export async function forwardConsole(request:Request,parts:string[],fetcher:typeof fetch=fetch):Promise<Response> {
 const path=targetPath(parts,request.method);if(!path)return failure(404,'Unknown console action.');
 const mutation=request.method!=='GET';
 if(mutation&&request.headers.get('origin')!==consoleOrigin(request))return failure(403,'The request origin was rejected.');
 const cookie=request.headers.get('cookie');if(!cookie)return failure(401,'Sign in with an authorized employee account.');
 const providerCheck=mutation&&parts[0]==='finance'&&parts[1]==='monnify-collections';
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),providerCheck?20000:8000);
 try {
  const origin=new URL(process.env.PLATFORM_API_ORIGIN||process.env.NEXT_PUBLIC_API_BASE_URL||'http://127.0.0.1:4000');
  if(!['http:','https:'].includes(origin.protocol)||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash)throw new Error('Invalid API origin');
  const headers:Record<string,string>={cookie,'x-request-id':crypto.randomUUID()};
  if(parts[0]==='admin'&&mutation&&(parts[1]==='service-policies'||parts[1]==='drive'&&parts[2]==='policies')){const id=request.headers.get('idempotency-key');if(id)headers['idempotency-key']=id;}
  if(mutation){headers.origin=request.headers.get('origin')!;headers['content-type']='application/json';}
  const options:RequestInit={headers,signal:controller.signal,cache:'no-store',redirect:'error'};
  if(parts[0]==='session'||parts[0]==='flags'&&!mutation){
   const guard=await fetcher(new URL('/v1/operations/management/overview',origin),options);
   if(!guard.ok)return failure([401,403].includes(guard.status)?guard.status:503,'Employee access could not be verified.');
  }
  const url=new URL(path,origin);const inputURL=new URL(request.url);
  const filters = parts[0] === 'market-report' ? ['country','days'] : parts[0]==='admin'
   ? ['q','status','limit','page','days','appId','kind','from','to','state','country','region','city','accountStatus','division','launchScope','action','market','vertical']
   : ['q','status','priority','category','unassigned','limit','days','action','appId','kind','from','to','state'];
  for(const key of filters){const value=inputURL.searchParams.get(key);if(value!==null){if(value.length>200)return failure(400,'Filter is too long.');url.searchParams.set(key,value);}}
  let body:string|undefined;
  if(['PATCH','POST','PUT'].includes(request.method)){
   body=await request.text();if(new TextEncoder().encode(body).length>(['workspace','admin'].includes(parts[0] ?? '')?200000:65536))return failure(413,'Request is too large.');
   let parsed:Record<string,unknown>;try{parsed=JSON.parse(body);}catch{return failure(400,'A JSON request is required.');}
   if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))return failure(400,'A JSON object is required.');
   if(parts[0]==='flags'&&(typeof parsed.reason!=='string'||parsed.reason.trim().length<3))return failure(400,'Record a reason for this policy change.');
   if(parts[0]==='cases'&&parts[2]==='messages'&&parsed.internal!==true)return failure(400,'This console accepts internal notes only.');
  }
  const upstream=await fetcher(url,{...options,method:request.method,body});
  if(!upstream.ok){
   const messages:Record<number,string>={401:'Employee sign-in is required.',403:'Your employee role does not allow this action.',404:'The requested record or API route was not found. Check that the Platform API is current.',409:'The record changed. Refresh before trying again.',400:'The service rejected these values.',503:'The Platform API is not ready. Check the API server and database, then retry.'};
   // Preserve bounded business-rule errors for role changes, never raw server/DB text.
   let message=messages[upstream.status]||'The platform could not complete this request.';
   if(['roles','workspace','admin'].includes(parts[0] ?? '')&&[400,404,409,422].includes(upstream.status)){
    try{const data=await upstream.json();const value=data?.error?.message;if(typeof value==='string'&&value.trim()&&value.length<=500)message=value;}catch{}
   }
   return failure(upstream.status,message);
  }
  const text=await upstream.text();if(text.length>2_000_000)return failure(502,'Platform response is too large.');
  let data;try{data=JSON.parse(text);}catch{return failure(502,'The platform returned an invalid response.');}
  if(parts.length===1&&parts[0]==='cases'&&inputURL.searchParams.get('appId')&&(data?.scope?.version!==1||data.scope.appId!==inputURL.searchParams.get('appId')))return failure(503,'Restart the Platform API to enable verified app case filtering.');
  if(parts[0]==='session'){if(!data?.user?.id)return failure(502,'The platform returned an incomplete identity.');return json({user:{id:data.user.id,displayName:data.user.displayName},employeeVerified:true});}
  return json(data,upstream.status);
 }catch{return failure(503,'The Platform API cannot be reached. Start the API server and check its connection, then retry.','API_UNAVAILABLE');}
 finally{clearTimeout(timer);}
}
