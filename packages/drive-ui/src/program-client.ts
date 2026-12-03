import {useEffect,useRef,useState} from 'react';
import {api,errorText} from './client';
export const PROGRAM_REFRESH='bazaara-drive:programs-refresh';
export function refreshPrograms(){window.dispatchEvent(new Event(PROGRAM_REFRESH));}
export function useProgramAction(){
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),alive=useRef(true),running=useRef(false),keys=useRef(new Map<string,string>());
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;keys.current.clear();};},[]);
 async function write<T>(path:string,body:unknown={},method='POST'){
  const identity=method+':'+path+':'+JSON.stringify(body);let key=keys.current.get(identity);if(!key){key=crypto.randomUUID();keys.current.set(identity,key);}
  const result=await api<T>(path,method,body,key);keys.current.delete(identity);return result;
 }
 async function run(task:()=>Promise<void>){if(running.current)return;running.current=true;setBusy(true);setError('');setNotice('');try{await task();}catch(cause){if(alive.current)setError(errorText(cause));}finally{running.current=false;if(alive.current)setBusy(false);}}
 return{busy,error,notice,write,run,setError,setNotice,alive};
}
