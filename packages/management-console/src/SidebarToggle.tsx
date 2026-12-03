'use client';
import './sidebar-toggle.css';
import {useEffect,useState} from 'react';
import {ConsoleIcon} from './ConsoleIcon';
export function useSidebarCollapse(key:string){
 const [collapsed,setCollapsed]=useState(false);
 useEffect(()=>{try{setCollapsed(localStorage.getItem(key)==='collapsed');}catch{}},[key]);
 function toggle(){const next=!collapsed;setCollapsed(next);try{localStorage.setItem(key,next?'collapsed':'expanded');}catch{}}
 return {collapsed,toggle};
}
export function SidebarToggle({collapsed,onToggle,controls}:{collapsed:boolean;onToggle:()=>void;controls:string}){
 const label=collapsed?'Expand sidebar':'Collapse sidebar';
 return <button type="button" className="console-sidebar-toggle" aria-label={label} title={label} aria-expanded={!collapsed} aria-controls={controls} onClick={onToggle}><ConsoleIcon name="chevron" size={16}/></button>;
}
