'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {useRouter} from 'next/navigation';
import { categories, products, type Product, type ProductGroup } from '../lib/products';
import { savedAppIds, workspaceShortcut } from '../lib/navigation.mjs';
import { ProductGlyph } from '../lib/ProductGlyph';
import type { IdentityState } from '../lib/identity';

const tabs = ['Overview', 'All apps', 'Favorites', 'Recent'] as const;
type Tab = typeof tabs[number];
const defaultPins = ['search', 'docs', 'bcloud-drive', 'bmail', 'calendar', 'contacts'];
const site = {
  search: process.env.NEXT_PUBLIC_SEARCH_ORIGIN || 'http://localhost:3020',
  bazid: process.env.NEXT_PUBLIC_BAZID_ORIGIN || 'http://localhost:3004',
  platform: process.env.NEXT_PUBLIC_PLATFORM_HOME_ORIGIN || 'http://localhost:3005',
};

function Icon({ name, className = '' }: { name: string; className?: string }) {
  const paths: Record<string, string> = {
    search: 'M21 21l-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
    home: 'm3 10 9-7 9 7v11h-6v-7H9v7H3z',
    apps: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    star: 'm12 3 3 6 6 .9-4.5 4.5 1 6.6-5.5-3-5.5 3 1-6.6L3 9.9 9 9z',
    clock: 'M12 7v6l4 2M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
    arrow: 'M5 12h14m-6-6 6 6-6 6',
    menu: 'M4 6h16M4 12h16M4 18h16',
    close: 'm6 6 12 12M18 6 6 18',
    shield: 'm12 2 8 3v6c0 6-8 11-8 11S4 17 4 11V5zM8 11l3 3 5-6',
    spark: 'm12 2 3 7 7 3-7 3-3 7-3-7-7-3 7-3z',
    moon: 'M20 15a9 9 0 0 1-11-11 9 9 0 1 0 11 11',
    sun: 'M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0',
  };
  return <svg aria-hidden="true" className={`ui-icon ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name] || paths.apps}/></svg>;
}
function Brand() {
  return <a href="/" className="brand" aria-label="Bazaara Workspace home"><span className="brand-symbol" aria-hidden="true">B<span/></span><span>Bazaara<small>Workspace</small></span></a>;
}
function AppIcon({ product }: { product: Product }) {
  return <span className={`app-icon icon-${product.color}`} aria-hidden="true"><ProductGlyph product={product}/></span>;
}

export function Workspace({ initialIdentity }: { initialIdentity: IdentityState }) {
  const router=useRouter();
  const user = initialIdentity.status === 'signed-in' ? initialIdentity.user : null;
  const [tab, setTab] = useState<Tab>('Overview');
  const [category, setCategory] = useState<ProductGroup | 'All'>('All');
  const [query, setQuery] = useState('');
  const [pins, setPins] = useState<string[]>(defaultPins);
  const [recent, setRecent] = useState<string[]>([]);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [online, setOnline] = useState(true);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [storageNotice, setStorageNotice] = useState('');
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const search = useRef<HTMLInputElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const sidebar = useRef<HTMLElement>(null);
  const pinKey = `bazaara:workspace:v2026:${user?.id || 'guest'}`;
  const ids = useMemo(() => products.map(product => product.id), []);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(pinKey);
      if (raw) {
        const stored = JSON.parse(raw);
        setPins(savedAppIds(stored.pins, ids));
        setRecent(savedAppIds(stored.recent, ids, 8));
      } else { setPins(defaultPins); setRecent([]); }
      const appearance = localStorage.getItem('bazaara:workspace:appearance');
      setTheme(appearance === 'dark' || (!appearance && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light');
    } catch { setStorageNotice('Browser preferences could not be read. You can still use your apps.'); }
    setOnline(navigator.onLine);
    const connection = () => setOnline(navigator.onLine);
    window.addEventListener('online', connection);
    window.addEventListener('offline', connection);
    const shortcut = (event: KeyboardEvent) => {
      const action = workspaceShortcut(event);
      if (action === 'search') { event.preventDefault(); setTab('All apps'); setMobileOpen(false); search.current?.focus(); }
      if (action === 'close') { setMobileOpen(false); search.current?.blur(); }
    };
    window.addEventListener('keydown', shortcut);
    return () => { window.removeEventListener('keydown', shortcut); window.removeEventListener('online', connection); window.removeEventListener('offline', connection); };
  }, [pinKey, ids]);

  useEffect(() => {
    if (!mobileOpen) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    sidebar.current?.querySelector<HTMLElement>('button')?.focus();
    const trap = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const controls = Array.from(sidebar.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled])') || []);
      const first = controls[0], last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    window.addEventListener('keydown', trap);
    return () => { document.body.style.overflow = before; window.removeEventListener('keydown', trap); menuButton.current?.focus(); };
  }, [mobileOpen]);

  function save(nextPins: string[], nextRecent: string[]) {
    try { localStorage.setItem(pinKey, JSON.stringify({ pins: nextPins, recent: nextRecent })); setStorageNotice(''); }
    catch { setStorageNotice('Your preferences apply now, but could not be saved on this browser.'); }
  }
  function pin(id: string) { const next = pins.includes(id) ? pins.filter(value => value !== id) : [...pins, id]; setPins(next); save(next, recent); }
  function opened(id: string) { const next = [id, ...recent.filter(value => value !== id)].slice(0, 8); setRecent(next); save(pins, next); }
  function navigate(next: Tab, nextCategory: ProductGroup | 'All' = 'All') { setTab(next); setCategory(nextCategory); setQuery(''); setMobileOpen(false); }
  function appearance() { const next = theme === 'light' ? 'dark' : 'light'; setTheme(next); try { localStorage.setItem('bazaara:workspace:appearance', next); } catch { setStorageNotice('Appearance applies now, but could not be saved.'); } }
  async function logout() {
    setLogoutBusy(true); setLogoutError('');
    try {
      const response = await fetch('/api/session/logout', { method: 'POST', credentials: 'same-origin' });
      if (!response.ok) { const data = await response.json(); throw new Error(data.message || 'Sign-out failed. Please try again.'); }
      window.location.replace('/');
    } catch (error) { setLogoutError(error instanceof Error ? error.message : 'Sign-out failed. Please try again.'); setLogoutBusy(false); }
  }
  const filtered = useMemo(() => products.filter(product => (category === 'All' || product.category === category)
    && (tab !== 'Favorites' || pins.includes(product.id)) && (tab !== 'Recent' || recent.includes(product.id))
    && `${product.name} ${product.description} ${product.category}`.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => tab === 'Recent' ? recent.indexOf(a.id) - recent.indexOf(b.id) : a.name.localeCompare(b.name)), [tab, category, query, pins, recent]);
  const favorites = pins.map(id => products.find(product => product.id === id)).filter((product): product is Product => !!product);
  const displayName = user?.displayName.trim().split(/\s+/)[0] || 'there';
  const overview = tab === 'Overview' && !query && category === 'All';
  const signIn = `${site.bazid}/bazid/sign-in?from=workspace&returnTo=${encodeURIComponent(process.env.NEXT_PUBLIC_WORKSPACE_ORIGIN || 'http://localhost:3021/')}`;
  function card(product: Product) {
    return <article className="product-card" key={product.id}><div className="product-card-top"><AppIcon product={product}/><button type="button" className={`pin-button ${pins.includes(product.id) ? 'pinned' : ''}`} aria-label={`${pins.includes(product.id) ? 'Unpin' : 'Pin'} ${product.name}`} aria-pressed={pins.includes(product.id)} onClick={() => pin(product.id)}><Icon name="star"/></button></div>
      <h3>{product.name}</h3><p><strong>By Bazaara</strong> · {product.description}</p><div className="product-card-bottom"><small>{product.ecosystem ?? product.category}</small>{product.category==='Internet'&&<a className="internet-tools-link" href={`/internet/tools/${product.id==='bmap'?'maps':product.id==='bazlens'?'lens':product.id}`} aria-label={`Open ${product.name} tools`}>Tools</a>}{product.href ? <a href={product.href} onClick={() => opened(product.id)} aria-label={`Open ${product.name}`}>{product.status === 'preview' ? 'Preview' : 'Open'} <span aria-hidden="true" className="external-arrow"/></a> : <span className="planned">Coming later</span>}</div></article>;
  }
  return <div className="workspace-shell" data-theme={theme} data-workspace-release="bazaara-unified-2026">
    <a className="skip-link" href="#workspace-main">Skip to content</a>
    {mobileOpen && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setMobileOpen(false)}/>}
    <aside ref={sidebar} className={`workspace-sidebar ${mobileOpen ? 'is-open' : ''}`} aria-label="Workspace navigation" {...(mobileOpen ? { role: 'dialog', 'aria-modal': true } : {})}>
      <div className="sidebar-brand"><Brand/><button type="button" className="mobile-close icon-button" aria-label="Close navigation" onClick={() => setMobileOpen(false)}><Icon name="close"/></button></div>
      <nav className="main-nav" aria-label="Workspace views">{tabs.map((item, index) => <button type="button" className={tab === item && category === 'All' ? 'nav-item selected' : 'nav-item'} key={item} aria-current={tab === item && category === 'All' ? 'page' : undefined} onClick={() => navigate(item)}><Icon name={['home', 'apps', 'star', 'clock'][index]}/>{item}{item === 'Favorites' && <small>{pins.length}</small>}</button>)}</nav>
      <div className="nav-label">Explore by purpose</div><nav className="category-nav" aria-label="Product categories">{categories.map((item, index) => <button type="button" key={item} className={category === item ? 'category-item selected' : 'category-item'} onClick={() => navigate('All apps', item)}><i className={`category-dot color-${index}`}/>{item}</button>)}</nav>
      <div className="sidebar-bottom"><a className="platform-return" href={site.platform}><Icon name="apps"/>Bazaara platform <span aria-hidden="true" className="external-arrow"/></a><div className="privacy-note"><Icon name="shield"/><p>Your apps keep their own privacy and permissions.</p></div></div>
    </aside>
    <div className="workspace-body"><header className="workspace-header"><button ref={menuButton} className="mobile-toggle icon-button" type="button" aria-label="Open navigation" aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)}><Icon name="menu"/></button>
      <label className="workspace-search"><Icon name="search"/><input ref={search} type="search" aria-label="Find an app" placeholder="Search your apps…" value={query} onChange={event => { setQuery(event.target.value); if (event.target.value) setTab('All apps'); }}/><kbd>Ctrl K</kbd></label>
      <div className="header-actions"><button type="button" className="icon-button theme-toggle" aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} appearance`} onClick={appearance}><Icon name={theme === 'light' ? 'moon' : 'sun'}/></button>{user ? <a className="account-avatar" href={`${site.bazid}/account`} aria-label="Manage BazID account">{displayName.charAt(0).toUpperCase()}</a> : <a href={signIn} className="sign-in">Sign in <span aria-hidden="true" className="external-arrow"/></a>}</div>
    </header>
    <main id="workspace-main" className="workspace-main" tabIndex={-1}>
      {!online && <div className="notice" role="status">You’re offline. Your app shortcuts are still here; reconnect to use online services.</div>}
      {initialIdentity.status === 'unavailable' && <div className="notice notice-warning" role="status">Your account is temporarily unavailable. You can browse apps and <button type="button" onClick={() => router.refresh()}>retry your account</button>.</div>}
      {storageNotice && <div className="notice" role="status">{storageNotice}</div>}
      {overview ? <>
        <section className="welcome"><div><span className="eyebrow">YOUR CONNECTED WORKSPACE</span><h1>{user ? `Good to see you, ${displayName}.` : 'Make room for what’s next.'}</h1><p>Everything you need to create, connect and keep moving.</p></div><span className="edition">2026 edition <i/></span></section>
        <section className="workspace-hero"><div className="hero-copy"><span className="hero-label"><Icon name="spark"/>A world of possibilities</span><h2>Your next idea.<br/>All the right tools.</h2><p>Start with a search. Open a fresh document.<br className="desktop-break"/>{' '}Bring your people and projects together.</p><div className="hero-actions"><a href={site.search} className="primary-button" onClick={() => opened('search')}>Open BSearch <Icon name="arrow"/></a><button type="button" className="hero-secondary" onClick={() => navigate('All apps')}>Explore all apps <span aria-hidden="true" className="external-arrow"/></button></div></div><div className="hero-art" aria-hidden="true"><div className="art-orbit orbit-one"/><div className="art-orbit orbit-two"/><span className="art-core">B<span/></span><span className="floating-app float-document">≡</span><span className="floating-app float-mail">✉</span><span className="floating-app float-spark">✦</span><span className="art-caption">CREATE · CONNECT · DISCOVER</span></div></section>
        <section className="favorites-section"><div className="section-heading"><div><h2>Your everyday apps</h2><p>Pin the tools you reach for most. Saved on this browser.</p></div><button type="button" className="text-button" onClick={() => navigate('Favorites')}>Manage favorites <span aria-hidden="true" className="external-arrow"/></button></div>{favorites.length ? <div className="shortcut-grid">{favorites.map(product => <article className="shortcut-card" key={product.id}><AppIcon product={product}/>{product.href ? <a href={product.href} onClick={() => opened(product.id)}>{product.name}<span aria-hidden="true" className="external-arrow"/></a> : <span>{product.name}</span>}<small>{product.href ? product.description : 'Coming later'}</small></article>)}</div> : <div className="empty-state"><Icon name="star"/><h3>A little space for your favorites</h3><p>Choose the star on an app to keep it here.</p><button className="primary-button" onClick={() => navigate('All apps')}>Find your apps</button></div>}</section>
        <section className="workflow-section"><div className="section-heading"><div><h2>A good place to begin</h2><p>One click into the app that does the work.</p></div></div><div className="workflow-grid"><a href="http://localhost:3023" onClick={() => opened('docs')}><span className="workflow-symbol green">≡</span><div><h3>Put an idea on paper</h3><p>Write and shape it in Docs.</p></div><span aria-hidden="true" className="external-arrow"/></a><a href="http://localhost:3028" onClick={() => opened('calendar')}><span className="workflow-symbol violet">▦</span><div><h3>Make time for it</h3><p>Plan your day in BCalendar.</p></div><span aria-hidden="true" className="external-arrow"/></a><a href="http://localhost:3038" onClick={() => opened('bmap')}><span className="workflow-symbol aqua">◇</span><div><h3>Find your next place</h3><p>Explore with BMap.</p></div><span aria-hidden="true" className="external-arrow"/></a></div></section>
        <section className="recent-section"><div className="section-heading"><div><h2>Recently opened</h2><p>App shortcuts opened from Workspace on this browser.</p></div>{recent.length > 0 && <button type="button" className="text-button" onClick={() => { setRecent([]); save(pins, []); }}>Clear recent apps</button>}</div>{recent.length ? <div className="recent-apps">{recent.map(id => { const product = products.find(item => item.id === id); return product?.href ? <a key={id} href={product.href} onClick={() => opened(id)}><AppIcon product={product}/><span>{product.name}</span><Icon name="arrow"/></a> : null; })}</div> : <div className="recent-empty"><Icon name="clock"/><div><strong>Your next step starts here</strong><p>Apps you open will appear here for an easy return.</p></div></div>}</section>
      </> : <section className="directory"><div className="section-heading directory-heading"><div><span className="eyebrow">YOUR BAZAARA APPS</span><h1>{category !== 'All' ? category : tab === 'Favorites' ? 'Your favorites.' : tab === 'Recent' ? 'Recently opened.' : 'Find your next tool.'}</h1><p>{filtered.length} {filtered.length === 1 ? 'app' : 'apps'}{query ? ` matching “${query}”` : ' in this view'}. Each app manages its own content and permissions.</p></div><button type="button" className="text-button" onClick={() => { setQuery(''); setCategory('All'); }}>Clear filters</button></div><div className="category-chips" aria-label="Filter apps"><button type="button" aria-pressed={category === 'All'} onClick={() => setCategory('All')}>All</button>{categories.map(item => <button type="button" key={item} aria-pressed={category === item} onClick={() => setCategory(item)}>{item}</button>)}</div>{filtered.length ? <div className="product-grid">{filtered.map(card)}</div> : <div className="empty-state"><Icon name={tab === 'Favorites' ? 'star' : 'search'}/><h2>{tab === 'Favorites' ? 'Your favorites can start here.' : tab === 'Recent' ? 'A fresh start.' : 'No apps found.'}</h2><p>{tab === 'Recent' ? 'Open an app from Workspace to see it here.' : 'Try a different search or explore all apps.'}</p><button type="button" className="primary-button" onClick={() => navigate('All apps')}>Browse apps</button></div>}</section>}
      <footer className="workspace-footer"><span>Bazaara<span className="brand-period">.</span></span><p>Connected tools. Your possibilities.</p><a href={`${site.search}/about`}>About Bazaara <span aria-hidden="true" className="external-arrow"/></a><a href={`${site.search}/search-data`}>Privacy</a></footer>
    </main>
    {user && <div className="account-strip"><span className="account-avatar">{displayName.charAt(0).toUpperCase()}</span><div><strong>{user.displayName || 'BazID account'}</strong><small>{user.email || 'Signed in with BazID'}</small></div><a href={`${site.bazid}/account`}>Manage account</a><button type="button" onClick={logout} disabled={logoutBusy}>{logoutBusy ? 'Signing out…' : 'Sign out'}</button>{logoutError && <p role="alert">{logoutError}</p>}</div>}
    </div>
  </div>;
}
