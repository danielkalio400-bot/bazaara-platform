'use client';
import dynamic from 'next/dynamic';
const Board=dynamic(()=>import('../../../packages/bboard-ui/src/Board'),{ssr:false,loading:()=> <main className="workspace-loading"><h1>BBoard</h1><p>Preparing your keyboard…</p><a href="/">All apps</a></main>});
export default function KeyboardApp(){return <Board/>;}
