'use client';
import {useEffect,useRef} from 'react';
import {installFlowSheet} from './flow-sheet-gesture';
import './flow-preview.css';

export default function RideFlowTools({role}:{role:string}){
 const marker=useRef<HTMLSpanElement|null>(null);
 useEffect(()=>{
  const root=marker.current?.closest<HTMLElement>('.d-app');if(!root)return;const panels=new Map<HTMLElement,()=>void>();
  const scan=()=>{
   for(const [panel,dispose]of panels)if(!panel.isConnected||!root.contains(panel)){dispose();panels.delete(panel);}
   for(const panel of root.querySelectorAll<HTMLElement>('.d-trip-sheet'))if(!panels.has(panel))panels.set(panel,installFlowSheet(panel));
  };
  const observer=new MutationObserver(scan);observer.observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});scan();
  return()=>{observer.disconnect();for(const dispose of panels.values())dispose();};
 },[role]);
 return <span hidden ref={marker}/>;
}
