'use client';
import RouteFallback from '../../../packages/drive-ui/src/RouteFallback';
export default function ErrorPage({reset}:{error:Error&{digest?:string};reset:()=>void}){return <RouteFallback name='Bazaara Drive website' failed onRetry={reset} guidance='Try loading this page again.'/>;}
