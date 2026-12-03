'use client';
import {panelHeight} from './viewport-model';
import {useEffect,useRef,useState,type Dispatch,type SetStateAction} from 'react';
export function useHomePanel(enabled:boolean) {
 const [height,setHeight]=useState(54),panel=useRef<HTMLElement|null>(null),manual=useRef(false);
 useEffect(()=>{
  if(!enabled||!panel.current)return;const element=panel.current,journey=element.closest('.d-journey');if(!journey)return;
  let frame=0;
  const measure=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{
   const box=journey.getBoundingClientRect(),style=getComputedStyle(element),children=Array.from(element.children).filter(child=>{const css=getComputedStyle(child);return css.display!=='none'&&css.position!=='absolute'&&css.position!=='fixed';});
   const content=children.reduce((sum,child)=>{const css=getComputedStyle(child);return sum+child.getBoundingClientRect().height+parseFloat(css.marginTop||'0')+parseFloat(css.marginBottom||'0');},0)+Math.max(0,children.length-1)*parseFloat(style.rowGap||'0')+parseFloat(style.paddingTop||'0')+parseFloat(style.paddingBottom||'0');
   const header=journey.querySelector('.d-home-header')?.getBoundingClientRect().height??0;
   if(box.height>0)setHeight(old=>panelHeight(content,box.height,header,manual.current?old:undefined));
  });};
  const resize=new ResizeObserver(measure);resize.observe(journey);resize.observe(element);const watch=()=>{for(const child of element.children)resize.observe(child);measure();};
  const mutations=new MutationObserver(watch);mutations.observe(element,{childList:true,subtree:true,characterData:true});watch();
  return()=>{cancelAnimationFrame(frame);resize.disconnect();mutations.disconnect();};
 },[enabled]);
 const adjust:Dispatch<SetStateAction<number>>=next=>{manual.current=true;setHeight(next);};
 return {height,adjust,panel};
}
