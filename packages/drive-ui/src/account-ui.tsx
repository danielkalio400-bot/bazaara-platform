'use client';
import {useEffect,useRef,type ReactNode} from 'react';
import {animateDrivePage,markDriveBackNavigation} from './page-motion';
import {useDriveSeason} from './SeasonalGreeting';
import {useT} from './localization';
import {Icon} from './ui';
const extra:Record<string,string>={search:'M21 21l-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',map:'M2 5l6-3 8 3 6-3v17l-6 3-8-3-6 3zm6-3v17m8-14v17',family:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M12 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0m7 14v-2a4 4 0 0 0-3-4m0-12a4 4 0 0 1 0 8',work:'M3 7h18v14H3zM8 7V3h8v4M3 12a24 24 0 0 0 18 0m-10 1h2',calendar:'M4 5h16v16H4zM8 2v6M16 2v6M4 10h16',history:'M3 11a9 9 0 1 1 2 7M3 4v7h7m2-5v6l4 2',legal:'M6 3h9l4 4v14H6zm8 0v5h5M9 12h7M9 16h5',sliders:'M3 6h6m4 0h8M3 18h10m4 0h4M9 3v6m4 6v6'};
export function AccountIcon({name}:{name:string}){return extra[name]?<svg className="d-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={extra[name]}/></svg>:<Icon name={name}/>;}
export function AccountHeader({title,onBack,action}:{title:string;onBack?:()=>void;action?:ReactNode}){
 const t=useT(),theme=useDriveSeason();const heading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{heading.current?.focus({preventScroll:true});window.scrollTo(0,0);return animateDrivePage(heading.current?.closest<HTMLElement>('.da-page')??null);},[title]);
 return <header className="da-header" aria-description={theme?theme.label+' seasonal appearance':undefined}>{onBack&&<button type="button" className="da-back" aria-label="Go back" onClick={()=>{markDriveBackNavigation();onBack();}}><Icon name="back"/></button>}<h1 ref={heading} tabIndex={-1}>{t(title)}</h1>{action}</header>;
}
export function AccountRow({icon,title,subtitle,value,onClick,danger=false}:{icon:string;title:string;subtitle?:string;value?:string;onClick:()=>void;danger?:boolean}){
 const t=useT();return <button type="button" className={'da-row'+(danger?' da-danger':'')} onClick={onClick}><span className="da-tile"><AccountIcon name={icon}/></span><span className="da-row-copy"><strong>{t(title)}</strong>{subtitle&&<small>{t(subtitle)}</small>}</span>{value&&<span className="da-row-value">{value}</span>}<Icon name="chevron"/></button>;
}
