"use client";
import {useEffect,useRef,useState} from 'react';
import {DEFAULT_ROUTES} from './routes';
import './styles.css';
import './product-refresh.css';
export default function InternetApp({product='index'}:{product?:string}) {
 const root=useRef<HTMLDivElement>(null);
 const [error,setError]=useState(false);
 useEffect(()=>{let disposed=false;let cleanup:(()=>void)|undefined;
  import('./runtime.mjs').then(({mountInternet})=>{if(!disposed&&root.current)cleanup=mountInternet(root.current,product,{...DEFAULT_ROUTES,...((window as Window & {BAZAARA_INTERNET_ROUTES?:Record<string,string>}).BAZAARA_INTERNET_ROUTES||{})});}).catch(()=>{if(!disposed)setError(true);});
  return()=>{disposed=true;cleanup?.();};
 },[product]);
 return <div id="bz-internet" ref={root}>{error?<p role="alert">The app could not load. Refresh to retry.</p>:<p role="status">Opening Bazaara…</p>}</div>;
}
