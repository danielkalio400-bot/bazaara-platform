"use client";

import {useEffect,useState} from "react";
import type {LaunchApp} from "../../contracts/src/ecosystem";

export const contentOrigin = (host:string) => process.env.NEXT_PUBLIC_API_BASE_URL || (["localhost","127.0.0.1","[::1]"].includes(host) ? "http://"+host+":4000" : "");

type Content = {
  pages: Record<string, {heading:string;body:string;mediaId?:string|null;links:Array<{label:string;href:string}>}>;
  announcements: Array<{id:string;title:string;message:string;expiresAt:string|null}>;
};

export function usePublishedContent(app:LaunchApp) {
  const [content,setContent] = useState<Content|null>(null);
  useEffect(()=>{
    const host = window.location.hostname;
    const base = contentOrigin(host);
    if (!base) return;
    let active = true;
    let pending = false;
    async function load() {
      if (pending) return;
      pending = true;
      try {
        const response = await fetch(base.replace(/\/$/,"")+"/v1/ecosystem/content/"+app,{
          cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(5000),
        });
        if (active) setContent(response.ok ? await response.json() as Content : null);
      } catch { if (active) setContent(null); }
      finally { pending=false; }
    }
    void load();
    const timer=setInterval(load,30000);
    return ()=>{active=false;clearInterval(timer);};
  },[app]);
  return content;
}
