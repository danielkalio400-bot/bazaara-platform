'use client';
import {useEffect,useRef,useState} from 'react';
import {ConsoleIcon} from '../../../../packages/management-console/src/ConsoleIcon';
const owners:Record<string,string>={commerce:'Commerce operations',grocery:'Commerce operations',food:'Food operations',drive:'Mobility operations',logistics:'Logistics operations',pay:'Payments operations',businesses:'Business operations',support:'Customer support',risk:'Risk review',access:'Authorised staff managers',reports:'Operations management',feedback:'Product & service teams',audit:'Authorised reviewers',settings:'Authorised administrators'};
export function WorkspaceTools({active}:{active:string}){
 const [compact,setCompact]=useState(true);
 const [sections,setSections]=useState<{key:string;label:string}[]>([]);
 const headings=useRef<HTMLHeadingElement[]>([]);
 useEffect(()=>{try{setCompact(localStorage.getItem('bazaara.operations.density')!=='comfortable');}catch{}},[]);
 useEffect(()=>{document.documentElement.dataset.opsDensity=compact?'compact':'comfortable';},[compact]);
 useEffect(()=>{
  const content=document.getElementById('operations-content');
  if(!content)return;
  const update=()=>{
   // Suspense children may still be hydrating when this parent effect runs.
   // Read their headings without adding attributes to React-owned elements.
   headings.current=Array.from(content.querySelectorAll<HTMLHeadingElement>('main h2')).slice(0,12);
   const values=headings.current.map((heading,index)=>({key:String(index),label:heading.textContent?.trim()||'Section'}));
   setSections(old=>JSON.stringify(old)===JSON.stringify(values)?old:values);
  };
  update();
  const observer=new MutationObserver(update);
  observer.observe(content,{childList:true,subtree:true,characterData:true});
  return()=>{observer.disconnect();headings.current=[];};
 },[active]);
 const owner=owners[active.slice(1)];if(!owner)return null;
 return <div className="ops-workspace-tools"><div className="ops-owner"><ConsoleIcon name="social" size={15}/><span>{owner}</span></div><div className="ops-workspace-actions"><label>Layout<select aria-label="Workspace density" value={compact?'compact':'comfortable'} onChange={e=>{const value=e.target.value;setCompact(value==='compact');try{localStorage.setItem('bazaara.operations.density',value);}catch{}}}><option value="compact">Compact</option><option value="comfortable">Comfortable</option></select></label>{sections.length>1?<label>Jump to<select aria-label="Jump to page section" defaultValue="" onChange={e=>{if(e.target.value){const target=headings.current[Number(e.target.value)];if(target?.isConnected){target.scrollIntoView({block:'start'});if(target.hasAttribute('tabindex'))target.focus({preventScroll:true});}}e.target.value='';}}><option value="" disabled>Choose section</option>{sections.map(s=><option key={s.key} value={s.key}>{s.label}</option>)}</select></label>:null}</div></div>;
}
