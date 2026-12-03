'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { products, type Product } from '../../workspace-web/lib/products';
import { workspaceShortcut } from '../../workspace-web/lib/navigation.mjs';
import { contentOrigin, usePublishedContent } from '../../../packages/app-shell/src/content';
import { ProductGlyph } from '../../workspace-web/lib/ProductGlyph';

type Family = 'All apps' | 'Discover' | 'Create & work' | 'Connect' | 'Everyday life';
const families: Family[] = ['All apps', 'Discover', 'Create & work', 'Connect', 'Everyday life'];
const directory = products;
const socialIds = ['bchat', 'bicord', 'bazchat', 'bazcircle', 'bazmeet', 'bmail', 'calendar', 'contacts', 'groups'];
const discoverIds = ['search', 'bmap', 'translate', 'news', 'bazlens', 'zimzam', 'bazclips', 'baztune', 'biflix', 'bazgames'];
const lifeIds = ['shopping', 'food', 'grocery', 'drive', 'logistics', 'pharmacy', 'bazasport', 'wallet'];

function Symbol({ small = false }: { small?: boolean }) {
  return <span aria-hidden="true" className={small ? 'platform-symbol small' : 'platform-symbol'}>B<i/></span>;
}
function SearchIcon() { return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>; }
function AppIcon({ product }: { product: Product }) { return <span aria-hidden="true" className={`directory-icon icon-${product.color}`}><ProductGlyph product={product}/></span>; }

export default function Home() {
  const published = usePublishedContent("website")?.pages;
  const [family, setFamily] = useState<Family>('All apps');
  const [query, setQuery] = useState('');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [online, setOnline] = useState(true);
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    try { const saved = localStorage.getItem('bazaara:platform:appearance'); setTheme(saved === 'dark' || (!saved && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light'); } catch { /* Browser preference is optional. */ }
    setOnline(navigator.onLine);
    const connection = () => setOnline(navigator.onLine);
    const shortcut = (event: KeyboardEvent) => {
      if (workspaceShortcut(event) === 'search') { event.preventDefault(); document.getElementById('apps')?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' }); search.current?.focus({ preventScroll: true }); }
    };
    window.addEventListener('keydown', shortcut); window.addEventListener('online', connection); window.addEventListener('offline', connection);
    return () => { window.removeEventListener('keydown', shortcut); window.removeEventListener('online', connection); window.removeEventListener('offline', connection); };
  }, []);
  const visible = useMemo(() => directory.filter(product => {
    const member = family === 'All apps' || family === 'Discover' && discoverIds.includes(product.id)
      || family === 'Connect' && socialIds.includes(product.id) || family === 'Everyday life' && lifeIds.includes(product.id)
      || family === 'Create & work' && !discoverIds.includes(product.id) && !socialIds.includes(product.id) && !lifeIds.includes(product.id);
    return member && `${product.name} ${product.description} ${product.category}`.toLowerCase().includes(query.trim().toLowerCase());
  }).sort((a, b) => a.name.localeCompare(b.name)), [family, query]);
  function appearance() { const next = theme === 'light' ? 'dark' : 'light'; setTheme(next); try { localStorage.setItem('bazaara:platform:appearance', next); } catch { /* Applies for this visit. */ } }
  function explore(next: Family) { setFamily(next); setQuery(''); }

  return <div className="platform-page" data-theme={theme} data-platform-release="bazaara-unified-2026"><a href="#platform-main" className="skip-link">Skip to content</a>
    <header className="platform-header"><a href="/" className="platform-brand" aria-label="Bazaara home"><Symbol small/><span>Bazaara<span className="brand-dot">.</span></span></a><nav aria-label="Platform navigation">{published?.navigation?.links.length
      ? published.navigation.links.map(link => <a key={link.href + link.label} href={link.href}>{link.label}</a>)
      : <><a href="#apps">Our apps</a><a href={published?.about ? "#about" : "#coming-soon"}>About</a><a href="#coming-soon">Workspace <span aria-hidden="true" className="external-arrow"/></a></>}</nav><div className="platform-header-actions"><button type="button" className="appearance-toggle" aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} appearance`} onClick={appearance}>{theme === 'light' ? '☾' : '☼'}</button><a className="account-link" href="#coming-soon">Sign in <span aria-hidden="true" className="external-arrow"/></a></div></header>
    <main id="platform-main">
      {!online && <p className="offline-notice" role="status">You’re offline. Explore your app directory and reconnect to open online services.</p>}
      <section className="platform-hero"><div className="hero-copy"><span className="eyebrow"><i/>A WORLD OF POSSIBILITIES</span><h1>{published?.home?.heading ?? <>One world.<br/><span>More possibilities.</span></>}</h1><p>{published?.home?.body || <>Discover, create and connect with Bazaara.<br/>A thoughtful home for all the things you want to do.</>}</p><div className="hero-actions"><a href="#coming-soon" className="primary-link">Open your Workspace <span aria-hidden="true" className="external-arrow"/></a><a href="#apps" className="secondary-link">Find your next app <span aria-hidden="true">↓</span></a></div><div className="hero-footnote"><span className="footnote-symbol">✦</span><span>Independent apps. A familiar experience.</span></div></div>
        <div className="platform-art" aria-hidden="true">{published?.home?.mediaId && <img className="platform-featured-art" alt="" src={contentOrigin(window.location.hostname) + "/v1/ecosystem/media/" + published.home.mediaId}/>}<div className="art-glow"/><div className="orbit orbit-outer"/><div className="orbit orbit-inner"/><div className="main-symbol"><Symbol/><span>Bazaara</span></div><span className="orbit-app app-search">⌕</span><span className="orbit-app app-document">≡</span><span className="orbit-app app-chat">▱</span><span className="orbit-app app-mail">✉</span><span className="orbit-app app-cloud">☁</span><span className="orbit-app app-nova">✦</span><span className="art-speck speck-one"/><span className="art-speck speck-two"/><span className="art-speck speck-three"/></div>
      </section>
      <section className="possibility-cards" aria-label="Explore Bazaara"><a href="#apps" onClick={() => explore('Discover')} className="possibility-card discover"><span className="possibility-icon">⌕</span><div><small>GO A LITTLE FURTHER</small><h2>Discover something new.</h2><p>Search, explore places and follow the world.</p></div><span aria-hidden="true" className="external-arrow"/></a><a href="#apps" onClick={() => explore('Create & work')} className="possibility-card create"><span className="possibility-icon">✦</span><div><small>BRING IT TO LIFE</small><h2>Make your next idea real.</h2><p>Write, organize and find your creative flow.</p></div><span aria-hidden="true" className="external-arrow"/></a><a href="#apps" onClick={() => explore('Connect')} className="possibility-card connect"><span className="possibility-icon">▱</span><div><small>KEEP YOUR PEOPLE CLOSE</small><h2>Good things start together.</h2><p>Conversations, communities and shared time.</p></div><span aria-hidden="true" className="external-arrow"/></a></section>
      <section className="app-directory" id="apps"><div className="section-heading"><div><span className="eyebrow">THE BAZAARA COLLECTION</span><h2>A place for every possibility.</h2><p>Your next step starts with the right app.</p></div><label className="directory-search"><SearchIcon/><input ref={search} type="search" placeholder="Find an app…" aria-label="Find a Bazaara app" value={query} onChange={event => setQuery(event.target.value)}/><kbd>Ctrl K</kbd></label></div><nav className="family-tabs" aria-label="Filter app collection">{families.map(item => <button key={item} aria-pressed={family === item} type="button" onClick={() => setFamily(item)}>{item}</button>)}</nav><p className="directory-count" aria-live="polite">{visible.length} {visible.length === 1 ? 'app' : 'apps'}{query ? ` matching “${query}”` : ''}</p>
        {visible.length ? <div className="directory-grid">{visible.map(product => <article key={product.id} className="directory-card"><AppIcon product={product}/><div><h3>{product.href ? <a href={product.href === '/' ? '#coming-soon' : product.href}>{product.name}<span aria-hidden="true" className="external-arrow"/></a> : product.name}</h3><p><strong>By Bazaara</strong> · {product.description}</p>{product.status === 'preview' ? <small>Planning preview</small> : !product.href ? <small>Coming later</small> : null}</div></article>)}</div> : <div className="directory-empty"><SearchIcon/><h3>No matching apps.</h3><p>Try a different name or explore the full collection.</p><button onClick={() => { setFamily('All apps'); setQuery(''); }}>Show all apps</button></div>}
      </section>
      {(["about", "help"] as const).map(key=>published?.[key] && <section id={key} className="workspace-invitation" key={key}>
        <div><h2>{published[key].heading}</h2><p style={{whiteSpace:"pre-wrap"}}>{published[key].body}</p></div>
      </section>)}
      <section className="workspace-invitation"><div><span className="eyebrow">A LITTLE MORE CONNECTED</span><h2>Your tools. Your rhythm.<br/>Your Workspace.</h2><p>Keep your favorite apps together and make room for what matters.</p><a href="#coming-soon" className="primary-link">Explore Workspace <span aria-hidden="true" className="external-arrow"/></a></div><div className="invitation-apps" aria-hidden="true"><span className="invite-mail">✉</span><span className="invite-docs">≡</span><span className="invite-calendar">▦</span><span className="invite-search">⌕</span><span className="invite-files">□</span><span className="invite-ideas">✦</span></div></section>
    </main><footer className="platform-footer" id="coming-soon"><div><a href="/" className="footer-brand">Bazaara<span>.</span></a><p>A world of possibilities.</p></div><nav aria-label="Footer"><a href="#coming-soon">About</a><a href="#coming-soon">Privacy</a><a href="#coming-soon">Policies</a><a href="#coming-soon">Your BazID</a></nav><span>United States</span></footer>
  </div>;
}
