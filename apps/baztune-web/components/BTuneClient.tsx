'use client';
import dynamic from 'next/dynamic';
const BTune=dynamic(()=>import('./BtuneApp'),{ssr:false,loading:()=> <div className="btune-loading"><span>♫</span><h1>BTune</h1><p>Getting your music ready.</p></div>});
export default function BTuneClient(){return <BTune/>;}
