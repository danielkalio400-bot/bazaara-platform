export type AppLink={app:string;enabled:boolean;revision:number;changedAt:string|null};
export async function appConnection<T=any>(path:string,account='',method='GET',body?:unknown):Promise<T>{
 const response=await fetch('/api/auto-connection/'+path,{method,credentials:'same-origin',cache:'no-store',headers:{...(account?{'x-auto-account':account}:{}),...(body!==undefined?{'content-type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
 const data=await response.json();
 if(!response.ok)throw Object.assign(Error(typeof data.error==='string'?data.error:data.error?.message||'Account connection unavailable.'),{status:response.status});
 return data;
}
