'use client';
import {useEffect} from 'react';
import {motionAllowed,playMotion} from './motion-policy';
import './interaction-motion.css';

/** Optional motion on existing elements; no wrapper, layout, request or scroll interception. */
export default function MotionRuntime(){
 useEffect(()=>{
  const scope='.d-app,.drive-site-season,.console-modern,.drive-security-season',selector='.da-body>.da-card,.bw-section .bw-section-head,.bw-service-card,.console-page-heading,.drive-security-season .bazid-account-card';
  const seen=new WeakSet<Element>(),active=new Map<HTMLElement,()=>void>();
  const media=window.matchMedia('(prefers-reduced-motion: reduce)');
  const stop=()=>{for(const cancel of active.values())cancel();active.clear();
   // Page transitions are created by AccountHeader, outside this observer.
   for(const animation of document.getAnimations()){
    const target=(animation.effect as KeyframeEffect|null)?.target;
    if(target instanceof Element&&target.closest(scope)&&!motionAllowed(target)&&animation instanceof Animation){
     // CSS animation suppression belongs to the stylesheet, so it can resume safely.
     if(!('animationName' in animation)&&!('transitionProperty' in animation))animation.cancel();
    }
   }
  };
  const lifecycle=()=>{document.documentElement.dataset.bazaaraMotionPaused=String(document.visibilityState==='hidden');if(document.visibilityState==='hidden'||media.matches||document.documentElement.dataset.driveReduced==='true'||document.documentElement.dataset.driveSystemReducedMotion==='true'||document.querySelector('.d-app.d-reduced-motion,[data-motion-quiet=true]'))stop();};
  const observer=typeof IntersectionObserver==='undefined'?null:new IntersectionObserver(entries=>{
   for(const entry of entries){if(!entry.isIntersecting)continue;observer?.unobserve(entry.target);const el=entry.target as HTMLElement;
    if(!motionAllowed(el))continue;const cancel=playMotion(el,[{opacity:.82},{opacity:1}],{duration:160,easing:'ease-out'});active.set(el,cancel);
    // Cleanup follows the animation, not a timer that could outlive its page.
    for(const a of el.getAnimations())if(!('animationName' in a))void a.finished.then(()=>active.delete(el),()=>active.delete(el));
   }
  },{threshold:.08});
  const scan=(node:Element)=>{const candidates=[...(node.matches(selector)?[node]:[]),...node.querySelectorAll(selector)];for(const el of candidates){if(seen.has(el)||!el.closest(scope))continue;seen.add(el);if(el.getBoundingClientRect().top>=innerHeight-12)observer?.observe(el);}};
  scan(document.body);
  const changes=new MutationObserver(records=>{if(records.some(r=>r.type==='attributes'))lifecycle();for(const [el,cancel]of active)if(!el.isConnected){cancel();active.delete(el);}for(const r of records)for(const node of r.addedNodes)if(node instanceof Element)scan(node);});
  changes.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-motion-quiet']});
  const preferences=new MutationObserver(lifecycle);preferences.observe(document.documentElement,{attributes:true,attributeFilter:['data-drive-reduced','data-drive-system-reduced-motion']});
  document.addEventListener('visibilitychange',lifecycle);media.addEventListener('change',lifecycle);lifecycle();
  return()=>{changes.disconnect();preferences.disconnect();observer?.disconnect();stop();document.removeEventListener('visibilitychange',lifecycle);media.removeEventListener('change',lifecycle);delete document.documentElement.dataset.bazaaraMotionPaused;};
 },[]);
 return null;
}
