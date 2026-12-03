'use client';
import RouteFallback from '../../../packages/drive-ui/src/RouteFallback';
export default function ErrorPage({reset}:{error:Error&{digest?:string};reset:()=>void}){return <RouteFallback name='Bazaara Driver' failed onRetry={reset} guidance='Check your current trip or payment status before submitting an action again.'/>;}
