'use client';

import { useEffect, useRef, useState } from 'react';
import { pageLabel, resolveAddress, safeEntries, safeTabs, SEARCH_PROVIDERS, type BrowserEntry, type BrowserTab, type SearchProvider } from '../lib/browser-model';
import './browser-experience.css';

const STORAGE = 'bazaara-browser-v2';
const freshTab = (): BrowserTab => ({ id: crypto.randomUUID(), label: 'New tab', url: '', pinned: false });
const shortcuts = [
  { label: 'Search', url: 'http://localhost:3020/' },
  { label: 'Map', url: 'http://localhost:3038/' },
  { label: 'News', url: 'http://localhost:3040/' },
  { label: 'Translate', url: 'http://localhost:3039/' },
  { label: 'Lens', url: 'http://localhost:3041/' },
];

export function BrowserExperience() {
  const [tabs, setTabs] = useState<BrowserTab[]>([]);
  const [active, setActive] = useState('');
  const [address, setAddress] = useState('');
  const [bookmarks, setBookmarks] = useState<BrowserEntry[]>([]);
  const [history, setHistory] = useState<BrowserEntry[]>([]);
  const [panel, setPanel] = useState<'none' | 'bookmarks' | 'history' | 'settings'>('none');
  const [privateMode, setPrivateMode] = useState(false);
  const [dark, setDark] = useState(false);
  const [provider, setProvider] = useState<SearchProvider>('bazaara');
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState('');
  const addressRef = useRef<HTMLInputElement>(null);
  const privateSnapshot = useRef<{ tabs: BrowserTab[]; active: string } | null>(null);
  const current = tabs.find(tab => tab.id === active) || tabs[0];

  useEffect(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE) || '{}');
      const restored = safeTabs(parsed.tabs);
      const initial = restored.length ? restored : [freshTab()];
      setTabs(initial);
      setActive(initial.some(tab => tab.id === parsed.active) ? parsed.active : initial[0].id);
      setBookmarks(safeEntries(parsed.bookmarks));
      setHistory(safeEntries(parsed.history));
      setDark(parsed.dark === true);
      if (parsed.provider === 'google' || parsed.provider === 'yahoo') setProvider(parsed.provider);
    } catch { const initial = freshTab(); setTabs([initial]); setActive(initial.id); }
    setReady(true);
  }, []);
  useEffect(() => {
    if (!ready || privateMode) return;
    try { localStorage.setItem(STORAGE, JSON.stringify({ tabs: tabs.slice(0, 20), active, bookmarks: bookmarks.slice(0, 100), history: history.slice(0, 100), dark, provider })); }
    catch { setNotice('Browser storage is unavailable; changes may not persist.'); }
  }, [ready, privateMode, tabs, active, bookmarks, history, dark, provider]);
  useEffect(() => { setAddress(current?.url || ''); }, [current?.id, current?.url]);
  useEffect(() => {
    function keyboard(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'l') { event.preventDefault(); addressRef.current?.focus(); addressRef.current?.select(); }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 't') { event.preventDefault(); addTab(); }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'd') { event.preventDefault(); bookmarkCurrent(); }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'h') { event.preventDefault(); setPanel('history'); }
      if (event.key === 'Escape') setPanel('none');
    }
    window.addEventListener('keydown', keyboard); return () => window.removeEventListener('keydown', keyboard);
  });

  function addTab() {
    if (tabs.length >= 20) { setNotice('Close a tab before opening another.'); return; }
    const tab = freshTab(); setTabs(previous => [...previous, tab]); setActive(tab.id); setAddress(''); setPanel('none');
  }
  function closeTab(id: string) {
    const remaining = tabs.filter(tab => tab.id !== id);
    if (!remaining.length) { const tab = freshTab(); setTabs([tab]); setActive(tab.id); return; }
    setTabs(remaining); if (active === id) setActive(remaining[remaining.length - 1].id);
  }
  function open(raw: string) {
    const url = resolveAddress(raw, provider);
    if (!url) { setNotice('Enter a website address or search words. Unsafe address types are blocked.'); return; }
    const label = pageLabel(url);
    if (!privateMode) {
      const id = current?.id || freshTab().id;
      setTabs(previous => previous.map(tab => tab.id === id ? { ...tab, url, label } : tab));
      setHistory(previous => [{ id: crypto.randomUUID(), label, url, at: Date.now() }, ...previous].slice(0, 100));
    }
    setAddress(url);
    const opened = window.open(url, '_blank', 'noopener,noreferrer');
    setNotice(opened ? `${label} opened in a browser tab.` : 'Your browser blocked the new tab. Allow pop-ups for Workspace or use the Open link below.');
  }
  function bookmarkCurrent() {
    const url = resolveAddress(address || current?.url || '');
    if (!url) { setNotice('Open or enter a page before bookmarking it.'); return; }
    if (privateMode) { setNotice('Private mode does not save bookmarks.'); return; }
    if (bookmarks.some(item => item.url === url)) { setNotice('Already bookmarked.'); return; }
    setBookmarks(previous => [{ id: crypto.randomUUID(), label: pageLabel(url), url, at: Date.now() }, ...previous].slice(0, 100));
    setNotice('Bookmark saved on this browser.');
  }
  function togglePrivate() {
    if (privateMode) {
      const snapshot = privateSnapshot.current;
      if (snapshot) { setTabs(snapshot.tabs); setActive(snapshot.active); }
      privateSnapshot.current = null;
      setPrivateMode(false);
      setNotice('Private mode closed. Its Workspace tabs were discarded.');
    } else {
      privateSnapshot.current = { tabs, active };
      const tab = freshTab(); setTabs([tab]); setActive(tab.id); setPrivateMode(true);
      setNotice('Private Workspace mode on. Nothing opened here is added to local history. Your installed browser, network and visited sites may still retain data.');
    }
    setPanel('none'); setAddress('');
  }
  const displayUrl = resolveAddress(address, provider);
  return <main className={`bz-browser ${dark ? 'is-dark' : ''} ${privateMode ? 'is-private' : ''}`}>
    <header className="bz-browser-top"><a className="bz-browser-logo" href="/" aria-label="Bazaara Workspace">B<span>.</span></a><div className="bz-browser-tabs" role="tablist" aria-label="Workspace tabs">{ready && tabs.map(tab => <div className="bz-browser-tab-wrap" key={tab.id}><button type="button" role="tab" aria-selected={active === tab.id} className={active === tab.id ? 'selected' : ''} onClick={() => { setActive(tab.id); setPanel('none'); }}>{tab.pinned ? '◆ ' : ''}{tab.label}</button><button className="bz-browser-close" type="button" aria-label={`Close ${tab.label}`} onClick={() => closeTab(tab.id)}>×</button></div>)}</div><button className="bz-browser-icon" title="New tab (Ctrl+T)" aria-label="New tab" onClick={addTab}>＋</button><a className="bz-browser-workspace" href="/">Workspace ↗</a></header>
    <div className="bz-browser-toolbar"><button type="button" className="bz-browser-icon" onClick={() => setAddress('')} title="New address" aria-label="Clear address">⌂</button><form onSubmit={event => { event.preventDefault(); open(address); }} className="bz-browser-omnibox"><span aria-hidden="true">⌕</span><input ref={addressRef} type="text" spellCheck={false} autoCapitalize="off" autoComplete="off" aria-label="Search or enter address" value={address} onChange={event => setAddress(event.target.value)} placeholder={`Search with ${SEARCH_PROVIDERS[provider].label} or enter an address`}/><button type="button" aria-label="Bookmark current address" title="Bookmark (Ctrl+D)" onClick={bookmarkCurrent}>☆</button><button type="submit">Go ↗</button></form><label className="bz-browser-provider">Search engine <select value={provider} onChange={event => setProvider(event.target.value as SearchProvider)} aria-label="Search engine"><option value="bazaara">Bazaara</option><option value="google">Google</option><option value="yahoo">Yahoo</option></select></label><button type="button" className="bz-browser-icon" title="Bookmarks" aria-label="Bookmarks" onClick={() => setPanel(panel === 'bookmarks' ? 'none' : 'bookmarks')}>♧</button><button type="button" className="bz-browser-icon" title="History (Ctrl+H)" aria-label="History" onClick={() => setPanel(panel === 'history' ? 'none' : 'history')}>◷</button><button type="button" className="bz-browser-icon" title="Settings" aria-label="Settings" onClick={() => setPanel(panel === 'settings' ? 'none' : 'settings')}>☷</button></div>
    <div className="bz-browser-bookmarkbar"><span>QUICK ACCESS</span>{shortcuts.map(item => <button type="button" key={item.label} onClick={() => open(item.url)}>{item.label}</button>)}</div>
    <div className="bz-browser-body"><section className="bz-browser-main"><div className="bz-browser-kicker">BAZAARA SEARCH · YOUR NEW TAB</div><h1 className="bz-browser-wordmark">Bazaara<span>.</span></h1><p className="bz-browser-tagline">A world of possibilities.</p><form className="bz-browser-hero-search" onSubmit={event => { event.preventDefault(); open(address); }}><span aria-hidden="true">＋</span><input value={address} onChange={event => setAddress(event.target.value)} placeholder={provider === 'bazaara' ? 'Search the web' : `Search with ${SEARCH_PROVIDERS[provider].label}`} aria-label="Search the web"/><a href="http://localhost:3020/" title="Bazaara voice search" aria-label="Open Bazaara voice search">♩</a><a href="http://localhost:3020/?category=images" title="Bazaara image search" aria-label="Open Bazaara image search">◎</a><button type="submit">Search ↗</button></form><div className="bz-browser-search-note">Bazaara Search is the default. Selecting Google or Yahoo sends your search to that provider.</div><div className="bz-browser-search-actions"><a href="http://localhost:3020/?category=images">▧ <span>Search images</span></a><a href="http://localhost:3020/">▢ <span>Ask about files</span></a><a href="http://localhost:3020/">✧ <span>Brainstorm</span></a><button type="button" onClick={() => open('How stars are born')}>➜ <span>Surprise me</span></button></div><div className="bz-browser-tiles">{shortcuts.map((item, index) => <button type="button" key={item.label} onClick={() => open(item.url)}><span>{['⌕','◇','▤','文','◎'][index]}</span>{item.label}</button>)}</div>{notice && <div className="bz-browser-notice" role="status">{notice} {displayUrl && <a href={displayUrl} target="_blank" rel="noopener noreferrer">Open directly ↗</a>}</div>}<div className="bz-browser-clarity">Websites open in your installed browser. Workspace cannot display every external site inside this page or enforce browser-wide privacy protections.</div></section>
      {panel !== 'none' && <aside className="bz-browser-side" aria-label={`${panel} panel`}><div className="bz-browser-side-head"><h2>{panel === 'bookmarks' ? 'Bookmarks' : panel === 'history' ? 'History' : 'Settings'}</h2><button type="button" aria-label="Close panel" onClick={() => setPanel('none')}>×</button></div>{panel === 'settings' ? <div className="bz-browser-settings"><label><input type="checkbox" checked={dark} onChange={event => setDark(event.target.checked)}/> Dark appearance</label><button type="button" onClick={togglePrivate}>{privateMode ? 'Exit private mode' : 'Start private mode'}</button><p>Private mode only stops this Workspace page from recording new tabs, history and bookmarks. Your installed browser, network and visited websites may still record activity.</p><div className="bz-browser-shortcuts"><strong>Keyboard</strong><span>Ctrl+L · address</span><span>Ctrl+T · new tab</span><span>Ctrl+D · bookmark</span><span>Ctrl+H · history</span></div></div> : <><div className="bz-browser-list">{(panel === 'bookmarks' ? bookmarks : history).length ? (panel === 'bookmarks' ? bookmarks : history).map(item => <div key={item.id} className="bz-browser-list-item"><a href={item.url} target="_blank" rel="noopener noreferrer"><strong>{item.label}</strong><small>{item.url}</small></a>{panel === 'bookmarks' && <button type="button" onClick={() => setBookmarks(previous => previous.filter(saved => saved.id !== item.id))} aria-label={`Remove ${item.label}`}>×</button>}</div>) : <p className="bz-browser-empty">Nothing here yet.</p>}</div>{panel === 'history' && history.length > 0 && <button type="button" className="bz-browser-clear" onClick={() => { setHistory([]); setNotice('Workspace history cleared.'); }}>Clear Workspace history</button>}</>}</aside>}
    </div><footer className="bz-browser-footer"><span>{privateMode ? 'PRIVATE WORKSPACE SESSION' : `${tabs.length} WORKSPACE ${tabs.length === 1 ? 'TAB' : 'TABS'}`}</span><span>Default search: Bazaara owned index · Optional: Google, Yahoo</span></footer>
  </main>;
}
