export class APIError extends Error {constructor(message:string,public status:number){super(message);}}
export async function bookingAPI(path:string,method='GET',body?:unknown,account?:string){
  const response=await fetch('/api/connected/'+path,{
    method,credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000),
    headers:{accept:'application/json',...(body===undefined?{}:{'content-type':'application/json'}),...(account?{'x-booking-account':account}:{})},
    ...(body===undefined?{}:{body:JSON.stringify(body)})
  });
  const result=await response.json();
  if(!response.ok)throw new APIError(typeof result.error==='string'?result.error:'Booking could not complete this request.',response.status);
  return result;
}
