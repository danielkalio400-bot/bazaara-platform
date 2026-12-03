'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ConsoleIcon } from '../../../../packages/management-console/src/ConsoleIcon';
import { operationsNavigation, otherDestinations, primaryNavigation } from './operations-navigation';

export function OpsShell({active, children}:{active:string; children:ReactNode}) {
  const [surface, setSurface] = useState<'navigation'|'search'|null>(null);
  const [route, setRoute] = useState(active);
  useEffect(()=>{setRoute(window.location.pathname+window.location.search);},[active]);
  const [query, setQuery] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLElement|null>(null);
  const search = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const items = [...primaryNavigation, ...operationsNavigation.flatMap(group=>group.items), ...otherDestinations];
  const divisionRoute = items.find(item=>item.href===route)?.href ?? active;
  const current = items.find(item=>item.href===divisionRoute);
  const section = operationsNavigation.find(group=>group.items.some(item=>item.href===divisionRoute));
  const path = active.split('?')[0] ?? '/';
  const serviceByPath: Record<string,string> = {'/commerce':'shopping','/grocery':'grocery','/food':'food','/drive':'drive','/logistics':'logistics','/pay':'wallet','/businesses':'business'};
  const service = serviceByPath[path.split('/').slice(0,2).join('/')];
  const title = current?.label ?? items.find(item=>item.href===path)?.label ?? (path.startsWith('/drive/')?'Drive':path.startsWith('/apps/')?'App directory':'Workspace');

  function show(next:'navigation'|'search'){
    trigger.current=document.activeElement as HTMLElement;
    setSurface(next);
  }
  useEffect(()=>{
    function shortcut(event:KeyboardEvent){
      if(!event.isComposing && (event.metaKey||event.ctrlKey) && event.key.toLowerCase()==='k'){
        event.preventDefault();
        show('search');
      }
    }
    window.addEventListener('keydown',shortcut);
    return ()=>window.removeEventListener('keydown',shortcut);
  },[]);
  useEffect(()=>{
    const panel=dialog.current;
    if(surface && panel){
      if(!panel.open) panel.showModal();
      (surface==='search'?search.current:button.current)?.focus();
    } else if(panel?.open){
      panel.close();
      trigger.current?.focus();
    }
  },[surface]);

  function close(){
    setSurface(null);
    setQuery('');
  }

  function nav(){
    const links=(list:typeof primaryNavigation)=>list.map(item=>{
      const props={href:item.href,onClick:close,'aria-current':divisionRoute===item.href?'page' as const:undefined,className:'ops-desk-link'};
      const label=<><ConsoleIcon name={item.icon} size={17}/><span>{item.label}</span></>;
      return item.href.includes('?') || item.href===path ? <a key={item.href} {...props}>{label}</a> : <Link key={item.href} {...props}>{label}</Link>;
    });
    return <nav aria-label="Operations navigation" className="ops-desk-nav">
      <div className="ops-desk-primary">{links(primaryNavigation)}</div>
      {operationsNavigation.map(group=><div key={group.label} className="ops-desk-group" data-division={group.label.toLowerCase()}>
        <h2>{group.label}</h2>{links(group.items)}
      </div>)}
    </nav>;
  }

  const term=query.trim().toLowerCase();
  const results=items.filter(item=>!term || (item.label+' '+item.keywords).toLowerCase().includes(term));
  return <div className="console-modern console-operations ops-desk">
    <a className="console-skip" href="#operations-content">Skip to content</a>
    <aside className="ops-desk-sidebar">
      <Link className="ops-desk-brand" href="/" aria-label="Bazaara Operations home"><b>B</b><span>Bazaara<small>Operations</small></span></Link>
      {nav()}
    </aside>
    <div className="ops-desk-body">
      <header className="ops-desk-topbar">
        <button className="ops-desk-menu" type="button" aria-label="Open navigation" onClick={()=>show('navigation')}><ConsoleIcon name="menu" size={22}/></button>
        <div className="ops-desk-breadcrumb"><span>{section?.label ?? 'Operations'}</span><ConsoleIcon name="chevron" size={14}/><strong>{title}</strong></div>
        <button className="ops-desk-search" type="button" onClick={()=>show('search')} aria-label="Search Operations">
          <ConsoleIcon name="search" size={18}/><span>Find a page</span><kbd>Ctrl K</kbd>
        </button>
      </header>
      <div id="operations-content" tabIndex={-1} className={[service && 'ops-specialist',path==='/commerce/checkout-recovery' && 'ops-desk-recovery'].filter(Boolean).join(' ')} data-service={service}>{children}</div>
    </div>
    <dialog className="ops-desk-dialog" ref={dialog} aria-label={surface==='search'?'Search Operations':'Operations menu'}
      onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();close();}}}
      onCancel={event=>{event.preventDefault();close();}} onClick={event=>{if(event.target===dialog.current) close();}}>
      <div className="ops-desk-dialog-inner">
        <div className="ops-desk-dialog-heading"><strong>{surface==='search'?'Find a page':'Operations menu'}</strong>
          <button ref={button} type="button" onClick={close} aria-label="Close dialog"><ConsoleIcon name="close" size={18}/></button></div>
        {surface==='search'?<>
          <input ref={search} type="search" aria-label="Search page names" placeholder="Try Wallet, Grocery, or Drive" value={query} onChange={event=>setQuery(event.target.value)}/>
          <div className="ops-desk-results">
            {results.map(item=><a key={item.href} href={item.href} onClick={close}><ConsoleIcon name={item.icon} size={18}/>{item.label}<ConsoleIcon name="arrow" size={14}/></a>)}
            {results.length===0&&<p>No matching pages.</p>}
          </div>
        </>:nav()}
      </div>
    </dialog>
  </div>;
}

export function money(minor:number,currency='NGN'){
  return new Intl.NumberFormat('en-NG',{style:'currency',currency,maximumFractionDigits:0}).format(minor/100);
}
