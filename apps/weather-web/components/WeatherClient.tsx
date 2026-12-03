'use client';
import dynamic from 'next/dynamic';
const WeatherApp=dynamic(()=>import('./WeatherApp'),{ssr:false,loading:()=> <main className="weather-loading" aria-live="polite"><strong>Bazaara Weather</strong><p>Opening your forecast…</p></main>});
export default function WeatherClient(){return <WeatherApp/>}
