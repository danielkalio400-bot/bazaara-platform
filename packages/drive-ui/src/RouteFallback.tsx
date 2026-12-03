'use client';
import React from 'react';
type Props={name:string;failed?:boolean;onRetry?:()=>void;guidance?:string};
export default function RouteFallback({name,failed=false,onRetry,guidance}:Props){
 return <section className="bz-route-fallback" aria-label={name+(failed?' unavailable':' loading')} aria-busy={!failed}>
  <h1>{name}</h1>
  <p role={failed?'alert':'status'} aria-live={failed?'assertive':'polite'}>{failed?'This page could not be loaded. Its current status is unconfirmed.':'Loading. Please wait…'}</p>
  {failed?<><p>{guidance??'Try loading this page again.'}</p>{onRetry&&<button type="button" onClick={onRetry}>Try again</button>}</>:<div className="bz-route-skeleton" aria-hidden="true"><span/><span/></div>}
 </section>;
}
