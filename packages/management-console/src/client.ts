'use client';
import {useEffect,useRef,useState,useCallback} from 'react';
export class ConsoleRequestError extends Error {
 readonly status:number;readonly code?:string;
 constructor(message:string,status:number,code?:string){super(message);this.name='ConsoleRequestError';this.status=status;this.code=code;}
}
export async function consoleRequest<T=any>(path:string,options:RequestInit={}):Promise<T>{
 let response:Response;
 try{response=await fetch('/api/console/'+path,{...options,credentials:'same-origin',cache:'no-store',headers:{'content-type':'application/json',...options.headers}});}
 catch(cause){if(options.signal?.aborted)throw cause;throw new ConsoleRequestError('Cannot reach the console. Check the Operations server and retry.',0,'CONSOLE_UNAVAILABLE');}
 if(response.status===204)return undefined as T;
 let result:any;try{result=await response.json();}catch{throw new ConsoleRequestError('The console returned an unreadable response. Refresh and retry.',502,'INVALID_RESPONSE');}
 if(!response.ok)throw new ConsoleRequestError(result?.error?.message||'The console request failed.',response.status,result?.error?.code);
 return result as T;
}
export function useResource<T=any>(path:string|null){
 const [state,setState]=useState<{data:T|null;error:string;loading:boolean}>({data:null,error:'',loading:!!path});const [version,setVersion]=useState(0);const ref=useRef(0);
 useEffect(()=>{const revision=++ref.current;const controller=new AbortController();setState({data:null,error:'',loading:!!path});
  if(path)consoleRequest<T>(path,{signal:controller.signal}).then(data=>{if(ref.current===revision)setState({data,error:'',loading:false});}).catch(error=>{if(ref.current===revision&&!controller.signal.aborted)setState({data:null,error:error.message,loading:false});});
  return()=>{ref.current++;controller.abort();};
 },[path,version]);
 const refresh=useCallback(()=>setVersion(v=>v+1),[]);return {...state,refresh};
}
export function serviceURL(id:string,port:number,path:string,host?:{hostname:string;protocol:string},config:Record<string,unknown>={}):string{
 const raw=config[id];if(typeof raw==='string'){try{const url=new URL(raw);if(['http:','https:'].includes(url.protocol)&&!url.username&&!url.password)return new URL(path,url).href;}catch{}}
 const name=host?.hostname.replace(/^\[|\]$/g,'');if(!name||!(['localhost','127.0.0.1','::1'].includes(name)||/^10\.\d+\.\d+\.\d+$/.test(name)||/^192\.168\.\d+\.\d+$/.test(name)||/^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(name)))return '';
 return `${host!.protocol}//${name.includes(':')?'['+name+']':name}:${port}${path}`;
}
export function useLink(id:string,port:number,path='/'){
 const [link,setLink]=useState('');useEffect(()=>{let config={};try{config=JSON.parse(process.env.NEXT_PUBLIC_BAZAARA_APP_URLS||'{}');}catch{}setLink(serviceURL(id,port,path,window.location,config));},[id,port,path]);return link;
}
export function money(value:unknown,currency='NGN'){return typeof value==='number'&&Number.isSafeInteger(value)?new Intl.NumberFormat('en-NG',{style:'currency',currency}).format(value/100):'—';}
