'use client';
import RouteFallback from '../../../packages/drive-ui/src/RouteFallback';
export default function ErrorPage({reset}:{error:Error&{digest?:string};reset:()=>void}){return <RouteFallback name='Bazaara Operations' failed onRetry={reset} guidance='Review current records before repeating an action.'/>;}
