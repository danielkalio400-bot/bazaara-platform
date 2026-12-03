'use client';
import { useEffect, useState } from 'react';
import { appConfiguration, productURL, registry } from './app-registry';
export function useAppURLs() {
  const [urls,setURLs]=useState<Record<string,string>>({});
  useEffect(()=>{const config=appConfiguration();setURLs(Object.fromEntries(registry.map(app=>[app.id,productURL(app,config,window.location)])));},[]);
  return urls;
}
