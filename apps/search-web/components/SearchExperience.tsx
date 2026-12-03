'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import '../app/search-2026.css';
import '../app/search-v5.css';
import '../app/search-portal-v8_5.css';
import '../app/search-moments-v86.css';
import '../app/search-refresh-v11.css';
import '../app/search-results-v12.css';
import { SearchMoments } from './SearchMoments';
import SearchInputTools from './SearchInputTools';
import {readHistory,recordHistory,readPrefs,deleteHistoryEntry,deleteHistoryRange,exportLocalSearchData,SEARCH_PREFS_KEY,HISTORY_OPTIN_KEY,HISTORY_KEY,type HistoryEntry,type SearchPreferences} from './searchLocalHistory';
import SearchAppLauncher from './SearchAppLauncher';
import SearchSettingsPanel from './SearchSettingsPanel';
import SearchDialog from './SearchDialog';
import SearchLensIcon from './SearchLensIcon';
import useSearchSpeech from './useSearchSpeech';
import useSearchLens from './useSearchLens';
import SearchResultMetadata from './SearchResultMetadata';
import ReportResultDialog from './ReportResultDialog';
import SearchSourceControls, { validSearchScope, type SearchScope } from './SearchSourceControls';
import { SearchOverview, SearchQuickAnswer, SearchRefinements, SearchRelatedQueries, SearchCapabilities, useSearchSuggestions, SearchSuggestionList, SEARCH_REFINEMENT_DEFAULTS, type SearchRefinementValues, type SearchQuickAnswerData, type OverviewMode } from './SearchProductionFeatures';
/* BAZAARA_PLATFORM_SYNC_EFFECTS_V1 */
import {useSyncEffect,useSyncGuard} from "../../../packages/platform-sync/src/react";


type Category = 'web' | 'all' | 'images' | 'videos' | 'news' | 'shopping' | 'places' | 'maps' | 'books';
type Safety = 'off' | 'moderate' | 'strict';
type Region = string;
type RegionMeta = { country: Region; label: string; source: 'edge-ip' | 'geoip' | 'browser-locale' | 'unavailable'; auto: boolean };
type Result = { title: string; url: string; displayUrl: string; description: string; thumbnail?: string | null; age?: string; source?: string; retrievedAt?: string; publishedAt?: string; crawledAt?: string; category?: string; width?: number; height?: number; provenance?: { kind?: string; provider?: string; retrievedAt?: string; crawledAt?: string; publishedAt?: string }; place?: unknown; richMetadata?: { product?: { offers?: { price?: string | number; currency?: string; observedAt?: string; live?: boolean }[] }; video?: { duration?: string; uploadDate?: string }; book?: { isbn?: string; author?: string } } };
type SearchData = { results: Result[]; hasMore: boolean; provider: string; available?: boolean; reason?: string; message?: string; warnings?: string[]; notices?: string[]; quickAnswer?: SearchQuickAnswerData | null; modules?: { quickAnswer?: SearchQuickAnswerData | null }; relatedQueries?: string[]; correctedQuery?: string | { query: string }; privacy?: { notice?: string; providerReceivesQuery?: boolean } };
type ErrorData = { code: string; message: string };
type Pin = Pick<Result, 'title' | 'url' | 'displayUrl'>;
type DiscoverItem={title:string;url:string;source:string;image?:string;publishedAt?:string};
const REGIONS: { code: Region; label: string }[] = [
  { code: 'ALL', label: 'All regions' }, { code: 'NG', label: 'Nigeria' }, { code: 'GH', label: 'Ghana' },
  { code: 'KE', label: 'Kenya' }, { code: 'ZA', label: 'South Africa' }, { code: 'GB', label: 'United Kingdom' },
  { code: 'US', label: 'United States' }, { code: 'CA', label: 'Canada' }, { code: 'IN', label: 'India' },
];
function validRegion(value: string | null | undefined): Region {
  const normalized=(value||'').trim().toUpperCase();
  return normalized==='ALL'||/^[A-Z]{2}$/.test(normalized)?normalized:'ALL';
}
function regionLabel(code: Region): string {
  if(code==='ALL') return 'All regions';
  try { return new Intl.DisplayNames(['en'],{type:'region'}).of(code) || code; } catch { return REGIONS.find(r=>r.code===code)?.label || code; }
}
function browserRegion(): Region {
  try { return validRegion(new Intl.Locale(navigator.language||'en-US').region); } catch { return 'ALL'; }
}
const REGION_LANGUAGES: Record<string, string[]> = {
  NG: ['Hausa', 'Igbo', 'Yorùbá', 'Nigerian Pidgin'],
  GH: ['Twi', 'Ewe', 'Ga'],
  KE: ['Kiswahili'],
  ZA: ['isiZulu', 'isiXhosa', 'Afrikaans'],
  IN: ['हिन्दी', 'বাংলা', 'తెలుగు', 'मराठी'],
  CA: ['Français'],
};
function regionalLanguages(code: Region): string[] { return REGION_LANGUAGES[code] || []; }
const TABS: { id: Category; label: string; icon: IconName }[] = [
  { id: 'all', label: 'All', icon: 'globe' }, { id: 'images', label: 'Images', icon: 'image' }, { id: 'videos', label: 'Videos', icon: 'layout' }, { id: 'news', label: 'News', icon: 'news' },
];
const CATEGORIES: Category[] = ['web', 'all', 'images', 'videos', 'news', 'shopping', 'places', 'maps', 'books'];
function readRefinements(params: URLSearchParams): SearchRefinementValues {
  const result = { ...SEARCH_REFINEMENT_DEFAULTS };
  for (const key of Object.keys(result) as (keyof SearchRefinementValues)[]) {
    const value = params.get(key)?.slice(0, 253);
    if (value && (key !== 'sort' || value === 'relevance' || value === 'date')) Object.assign(result, { [key]: value });
  }
  return result;
}
type IconName = 'search' | 'globe' | 'image' | 'news' | 'map' | 'spark' | 'arrow' | 'chevron' | 'x' | 'filter' | 'shield' | 'bookmark' | 'copy' | 'check' | 'menu' | 'layout' | 'external' | 'clock' | 'mic' | 'camera' | 'grid' | 'home' | 'bell';
function Icon({ name, size = 19 }: { name: IconName; size?: number }) {
  if (name === 'camera') return <SearchLensIcon size={size}/>;
  if (name === 'mic') return <svg className="bz12-mic-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M9 10V5a3 3 0 0 1 6 0v5" stroke="#8d65ff"/><path d="M9 10v2a3 3 0 0 0 6 0v-2" stroke="#23d9ed"/><path d="M5.5 11.5v.5a6.5 6.5 0 0 0 13 0v-.5" stroke="#df55ef"/><path d="M12 18.5V22m-3 0h6" stroke="#538aff"/></svg>;
  const paths: Record<IconName, ReactNode> = {
    search: <><circle cx="10.8" cy="10.8" r="7.2" /><path d="m16.2 16.2 5 5" /></>,
    globe: <><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/></>,
    image: <><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8" cy="9" r="1.6"/><path d="m3 17 5-5 4 4 3-3 6 6"/></>,
    news: <><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></>,
    map: <><path d="m3 5 6-2 6 3 6-3v16l-6 2-6-3-6 3V5Zm6-2v15m6-12v15"/></>,
    spark: <><path d="m12 2 2.3 7.7L22 12l-7.7 2.3L12 22l-2.3-7.7L2 12l7.7-2.3L12 2Z"/></>,
    arrow: <><path d="M4 12h16m-7-7 7 7-7 7"/></>, chevron: <path d="m6 9 6 6 6-6"/>,
    x: <path d="M5 5 19 19M19 5 5 19"/>,
    filter: <><path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2" fill="currentColor" stroke="none"/><circle cx="15" cy="17" r="2" fill="currentColor" stroke="none"/></>,
    shield: <><path d="m12 2 8 4v6c0 5-3 8-8 10-5-2-8-5-8-10V6l8-4Z"/><path d="m8.5 12 2.5 2.5 4.5-5"/></>,
    bookmark: <path d="M6 4h12v17l-6-4-6 4V4Z"/>, copy: <><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></>,
    check: <path d="m5 12 4 4 10-10"/>, menu: <path d="M4 6h16M4 12h16M4 18h16"/>,
    layout: <><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M10 4v16"/></>,
    external: <><path d="M13 4h7v7M20 4l-9 9"/><path d="M19 14v5H5V5h6"/></>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    mic: <><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4m-4 0h8"/></>,
    grid: <><rect x="3" y="3" width="5" height="5" rx="1"/><rect x="10" y="3" width="5" height="5" rx="1"/><rect x="17" y="3" width="5" height="5" rx="1"/><rect x="3" y="10" width="5" height="5" rx="1"/><rect x="10" y="10" width="5" height="5" rx="1"/><rect x="17" y="10" width="5" height="5" rx="1"/><rect x="3" y="17" width="5" height="5" rx="1"/><rect x="10" y="17" width="5" height="5" rx="1"/><rect x="17" y="17" width="5" height="5" rx="1"/></>,
    camera: <><path d="M3 7h4l2-3h6l2 3h4v12H3V7Z"/><circle cx="12" cy="13" r="3.5"/></>,
    home: <><path d="m3 10 9-7 9 7M5 9v12h5v-7h4v7h5V9"/></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}
function appUrl(slug: string, port: number): string | undefined {
  if (typeof window === 'undefined') return;
  try {
    const overrides = JSON.parse(process.env.NEXT_PUBLIC_BAZAARA_APP_URLS || '{}') as Record<string, unknown>;
    if (typeof overrides[slug] === 'string') {
      const configured = new URL(overrides[slug]);
      if (configured.protocol === 'https:' && !configured.username && !configured.password) return configured.href;
    }
  } catch { /* malformed deployment URLs do not compromise local navigation */ }
  const host = window.location.hostname;
  return ['localhost', '127.0.0.1', '::1'].includes(host) ? `${window.location.protocol}//${host.includes(':') ? `[${host}]` : host}:${port}/` : undefined;
}
function readUrl() {
  const params = new URLSearchParams(window.location.search);
  const requestedCategory = params.get('category');
  const requestedSafety = params.get('safe');
  const requestedCountry = params.get('country')?.toUpperCase();
  const requestedPage = Number(params.get('page') || '1');
  return {
    q: (params.get('q') || '').trim().slice(0, 200),
    category: (CATEGORIES.includes(requestedCategory as Category) ? requestedCategory : 'web') as Category,
    safe: (['off', 'moderate', 'strict'].includes(requestedSafety || '') ? requestedSafety : 'moderate') as Safety,
    country: validRegion(requestedCountry),
    page: Number.isInteger(requestedPage) && requestedPage >= 1 && requestedPage <= 10 ? requestedPage : 1,
    source: validSearchScope(params.get('source')),
    filters: readRefinements(params),
  };
}
function safeResult(raw: Result): Result | null {
  if (typeof raw?.title !== 'string' || typeof raw?.url !== 'string') return null;
  try {
    const url = new URL(raw.url);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
    return { title: raw.title.slice(0, 250), url: url.href, displayUrl: url.hostname.replace(/^www\./, ''),
      description: typeof raw.description === 'string' ? raw.description.slice(0, 800) : '',
      thumbnail: typeof raw.thumbnail === 'string' && /^https:\/\//i.test(raw.thumbnail) ? raw.thumbnail : null,
      age: typeof raw.age === 'string' ? raw.age.slice(0, 50) : undefined,
      source: typeof raw.source === 'string' ? raw.source.slice(0, 80) : undefined,
      retrievedAt: typeof raw.retrievedAt === 'string' ? raw.retrievedAt.slice(0, 50) : undefined,
      publishedAt: typeof raw.publishedAt === 'string' ? raw.publishedAt.slice(0, 50) : undefined,
      crawledAt: typeof raw.crawledAt === 'string' ? raw.crawledAt.slice(0, 50) : undefined,
      category: typeof raw.category === 'string' ? raw.category.slice(0, 20) : undefined,
      width: typeof raw.width==='number'?raw.width:undefined, height: typeof raw.height==='number'?raw.height:undefined,
      provenance: raw.provenance&&typeof raw.provenance==='object'?raw.provenance:undefined,
      place: raw.place,
      richMetadata: raw.richMetadata && typeof raw.richMetadata === 'object' ? raw.richMetadata : undefined };
  } catch { return null; }
}
export function SearchExperience() {
const __bzEffectGuard2=useSyncGuard();

const __bzEffectGuard1=useSyncGuard();

const __bzEffectGuard0=useSyncGuard();

  const [query, setQuery] = useState(''); const [searched, setSearched] = useState('');
  const [category, setCategory] = useState<Category>('web'); const [safe, setSafe] = useState<Safety>('moderate');
  const [source, setSource] = useState<SearchScope>('auto');
  const sourceRef = useRef<SearchScope>('auto');
  const [country, setCountry] = useState<Region>('ALL'); const [regionMeta,setRegionMeta]=useState<RegionMeta>({country:'ALL',label:'Detecting region…',source:'unavailable',auto:true}); const [autoRegion,setAutoRegion]=useState(true); const [page, setPage] = useState(1);
  const [data, setData] = useState<SearchData | null>(null); const [error, setError] = useState<ErrorData | null>(null);
  const [loading, setLoading] = useState(false);
  const [thumbnails] = useState(true); const [moreOpen, setMoreOpen] = useState(false); const [toolsOpen, setToolsOpen] = useState(false);
  const [focusUrl, setFocusUrl] = useState<string | null>(null); const [launcherOpen,setLauncherOpen]=useState(false); const [settingsOpen,setSettingsOpen]=useState(false); const [settingsTab,setSettingsTab]=useState<'preferences'|'advanced'|'history'|'privacy'>('preferences');
  const [pins, setPins] = useState<Pin[]>([]); const [notice, setNotice] = useState('');
  const [addOpen,setAddOpen]=useState(false); const [history,setHistory]=useState<HistoryEntry[]>([]);const [historyEnabled,setHistoryEnabled]=useState(false);
  const [prefs,setPrefs]=useState<SearchPreferences>({language:'auto',newTab:true,suggestions:true,spokenAnswers:false});
  const [showSuggestions,setShowSuggestions]=useState(false);
  const [activeSuggestion,setActiveSuggestion]=useState(-1);
  const [filters,setFilters]=useState<SearchRefinementValues>({ ...SEARCH_REFINEMENT_DEFAULTS });
  const filterRef=useRef<SearchRefinementValues>({ ...SEARCH_REFINEMENT_DEFAULTS });
  const [overviewMode,setOverviewMode]=useState<OverviewMode>('overview');
  const [novaMode,setNovaMode]=useState(false);
  const [links, setLinks] = useState<Record<string, string>>({});
  const [aboutUrl,setAboutUrl]=useState<string|null>(null);
  const [reportResult,setReportResult]=useState<Pick<Result,'url'|'title'>|null>(null);
  const {lensOpen,setLensOpen,lensMode,setLensMode,lensFile,lensPreview,lensUrl,setLensUrl,lensLoading,lensImporting,lensError,lensResult,chooseLensFile,importLensUrl,analyzeLens,clearLens,closeLens}=useSearchLens({onNotice:setNotice});
  const [screen,setScreen] = useState<'Home'|'Search'|'Notifications'|'Activity'>('Home');
  const [dark,setDark] = useState(false);
  const [discover,setDiscover]=useState<DiscoverItem[]>([]);
  const [discoverOpen,setDiscoverOpen] = useState(false);
  const [infoPage,setInfoPage] = useState<'advertising'|'how'|null>(null);
  const input = useRef<HTMLInputElement>(null); const controller = useRef<AbortController | null>(null); const lensInput=useRef<HTMLInputElement>(null);

  const search = useCallback(async (next: { q: string; category: Category; safe: Safety; country: Region; page?: number; filters?: SearchRefinementValues; source?: SearchScope }, push = true) => {
    const q = next.q.trim().replace(/\s+/g, ' ').slice(0, 200);
    const requestedSource = next.source ?? sourceRef.current;
    sourceRef.current = requestedSource; setSource(requestedSource);
    const requestedPage = next.category === 'images' ? 1 : (next.page || 1);
    controller.current?.abort(); setScreen(q?'Search':'Home'); setQuery(q); setSearched(q); setCategory(next.category); setSafe(next.safe);
    setCountry(next.country); setPage(requestedPage); setFocusUrl(null); setData(null); setError(null);
    if (!q) { setLoading(false); if (push) window.history.pushState(null, '', window.location.pathname); return; }
    const params = new URLSearchParams({ q, category: next.category, safe: next.safe, country: next.country, page: String(requestedPage) });
    if (requestedSource === 'personal') params.delete('country');
    if (requestedSource !== 'auto') params.set('source', requestedSource);
    try{if(readPrefs().incognito)params.set('incognito','1');}catch{}
    const refinements = next.filters || filterRef.current;
    filterRef.current = refinements; setFilters(refinements);
    for (const [key, value] of Object.entries(refinements)) if (value && value !== SEARCH_REFINEMENT_DEFAULTS[key as keyof SearchRefinementValues]) params.set(key, value);
    if (push) {
      if (requestedSource === 'personal') window.history.replaceState(null, '', `?${new URLSearchParams({source:'personal',category:next.category})}`);
      else window.history.pushState(null, '', `?${params}`);
      // Optional local history, off by default. No server-side history added.
      try {if (requestedSource !== 'personal') setHistory(recordHistory({q,category:next.category,at:Date.now()}));} catch {/* Private browsing can disable storage. */}
    }
    const task = new AbortController(); controller.current = task; setLoading(true);
    try {
      const response = requestedSource === 'personal'
        ? await fetch('/api/search', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(params)), signal: task.signal, cache: 'no-store', credentials: 'same-origin' })
        : await fetch(`/api/search?${params}`, { signal: task.signal, cache: 'no-store', credentials: 'same-origin' });
      const body: unknown = await response.json();
      if (task.signal.aborted) return;
      if (!response.ok) {
        const reason = body as Partial<ErrorData>;
        setError({ code: typeof reason.code === 'string' ? reason.code : 'SEARCH_FAILED', message: typeof reason.message === 'string' ? reason.message : 'The search provider is unavailable.' });
        return;
      }
      const parsed = body as Partial<SearchData>;
      setData({ results: Array.isArray(parsed.results) ? parsed.results.map(safeResult).filter((r): r is Result => r !== null) : [],
        hasMore: parsed.hasMore === true, provider: typeof parsed.provider === 'string' ? parsed.provider : 'connected provider',
        privacy: parsed.privacy, available: parsed.available, reason:parsed.reason, message: parsed.message,
        notices: Array.isArray(parsed.notices) ? parsed.notices.filter((value): value is string=>typeof value==='string').slice(0, 5) : [],
        warnings: Array.isArray(parsed.warnings) ? parsed.warnings.filter((value): value is string=>typeof value==='string').slice(0, 5) : [],
        quickAnswer: parsed.quickAnswer || parsed.modules?.quickAnswer || null,
        relatedQueries: Array.isArray(parsed.relatedQueries) ? parsed.relatedQueries.filter((value): value is string=>typeof value==='string').slice(0, 8) : [],
        correctedQuery: parsed.correctedQuery });
    } catch { if (!task.signal.aborted) setError({ code: 'NETWORK_ERROR', message: 'Could not reach the search service. Check its connection and try again.' }); }
    finally { if (!task.signal.aborted) setLoading(false); }
  }, []);
  const speech = useSearchSpeech({ language:prefs.language, rate:prefs.speechRate, onSubmit:spoken=>{setQuery(spoken);void search({q:spoken,category,safe,country});}, onNotice:setNotice });
  const { voiceOpen,voiceListening,voiceStarting,voiceTranscript,voiceError,startVoice:voiceSearch,closeVoice,submitVoice,speakExcerpt } = speech;
  const { suggestions }=useSearchSuggestions({query,country,source,enabled:prefs.suggestions&&!prefs.incognito&&source!=='personal'&&showSuggestions,history:historyEnabled&&!prefs.incognito&&source!=='personal'?history:[]});
  const suggestionsVisible=showSuggestions&&suggestions.length>0&&prefs.suggestions&&!prefs.incognito&&source!=='personal';
  useEffect(()=>setActiveSuggestion(-1),[query]);
  useSyncEffect(() => {
const __bzEffectCurrent0=__bzEffectGuard0();

    ((value:Parameters<typeof setLinks>[0])=>__bzEffectCurrent0()?setLinks(value):undefined)(Object.fromEntries(([['bmap',3038], ['translate',3039], ['news',3040], ['bazlens',3041], ['workspace',3021], ['shopping',3003], ['business',3001], ['bazid',3004], ['bazclips',3014], ['learn',3048], ['bmail',3036]] as const)
      .map(([slug, port]) => [slug, appUrl(slug, port)]).filter((pair): pair is [string,string] => typeof pair[1] === 'string')));
    try {((value:Parameters<typeof setHistory>[0])=>__bzEffectCurrent0()?setHistory(value):undefined)(readHistory());((value:Parameters<typeof setHistoryEnabled>[0])=>__bzEffectCurrent0()?setHistoryEnabled(value):undefined)(localStorage.getItem(HISTORY_OPTIN_KEY)==='on');((value:Parameters<typeof setPrefs>[0])=>__bzEffectCurrent0()?setPrefs(value):undefined)(readPrefs());}catch{}
    try {const savedTheme=localStorage.getItem('bazaara-search-theme-v5');((value:Parameters<typeof setDark>[0])=>__bzEffectCurrent0()?setDark(value):undefined)(savedTheme === 'dark');const storedSafe=localStorage.getItem('bazaara-search-safety-v85');if(storedSafe&&['off','moderate','strict'].includes(storedSafe)&&!new URLSearchParams(window.location.search).has('safe'))((value:Parameters<typeof setSafe>[0])=>__bzEffectCurrent0()?setSafe(value):undefined)(storedSafe as Safety);}catch{}
    try {
      const stored: unknown = JSON.parse(localStorage.getItem('bazaara-search-saved-v2') || '[]');
      if (Array.isArray(stored)) ((value:Parameters<typeof setPins>[0])=>__bzEffectCurrent0()?setPins(value):undefined)(stored.filter((p): p is Pin => !!p && typeof p.title === 'string' && typeof p.url === 'string' && typeof p.displayUrl === 'string' && !!safeResult({title:p.title,url:p.url,displayUrl:p.displayUrl,description:''})).slice(0, 40));
    } catch { /* browser may disable local storage */ }
    const sync = () => { const state = readUrl(); void search(state, false); };
    sync(); window.addEventListener('popstate', sync);
    const entryTool = new URLSearchParams(window.location.search).get('tool');
    if (entryTool === 'lens') setLensOpen(true);
    if (entryTool === 'apps') ((value:Parameters<typeof setLauncherOpen>[0])=>__bzEffectCurrent0()?setLauncherOpen(value):undefined)(true);
    const keys = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.altKey && event.key.toLowerCase() === 'i') { event.preventDefault(); ((value:Parameters<typeof setLauncherOpen>[0])=>__bzEffectCurrent0()?setLauncherOpen(value):undefined)(value=>!value); ((value:Parameters<typeof setSettingsOpen>[0])=>__bzEffectCurrent0()?setSettingsOpen(value):undefined)(false); }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); input.current?.focus(); input.current?.select(); }
      if (event.key === '/' && !event.ctrlKey && !event.metaKey && !['INPUT','TEXTAREA'].includes(target?.tagName || '')) { event.preventDefault(); input.current?.focus(); }
      if (event.key === 'Escape') { ((value:Parameters<typeof setLauncherOpen>[0])=>__bzEffectCurrent0()?setLauncherOpen(value):undefined)(false); ((value:Parameters<typeof setSettingsOpen>[0])=>__bzEffectCurrent0()?setSettingsOpen(value):undefined)(false); ((value:Parameters<typeof setMoreOpen>[0])=>__bzEffectCurrent0()?setMoreOpen(value):undefined)(false); ((value:Parameters<typeof setToolsOpen>[0])=>__bzEffectCurrent0()?setToolsOpen(value):undefined)(false); setLensOpen(false); }
    };
    window.addEventListener('keydown', keys);
    return () => { window.removeEventListener('popstate', sync); window.removeEventListener('keydown', keys); controller.current?.abort(); };
  }, [search],["account","platform"],{...({}),onAccessLost:()=>{__bzEffectGuard2();__bzEffectGuard1();__bzEffectGuard0();setSearched('');setAutoRegion(true);setData(null);setError('Your access changed. Sign in again or contact an authorized administrator.');setLoading(false);setMoreOpen(false);setToolsOpen(false);setFocusUrl(null);setLauncherOpen(false);setSettingsOpen(false);setPins([]);setNotice('');setAddOpen(false);setHistory([]);setHistoryEnabled(false);setNovaMode(false);setLinks({});setAboutUrl(null);setReportResult(null);setDark(false);setDiscover([]);setDiscoverOpen(false);setInfoPage(null);}});
  useSyncEffect(()=>{
const __bzEffectCurrent1=__bzEffectGuard1();
if(!discoverOpen)return;let active=true;void fetch('/api/discover',{cache:'no-store'}).then(async r=>r.ok?await r.json():null).then((data:{articles?:DiscoverItem[]}|null)=>{if(!active||!Array.isArray(data?.articles))return;((value:Parameters<typeof setDiscover>[0])=>__bzEffectCurrent1()?setDiscover(value):undefined)(data.articles.filter(a=>a&&typeof a.title==='string'&&/^https:\/\//.test(a.url)).slice(0,6));}).catch(()=>{/* Discovery still offers editorial Moments and product links. */});return()=>{active=false;};},[discoverOpen],["account","platform"],{...({}),onAccessLost:()=>{__bzEffectGuard2();__bzEffectGuard1();__bzEffectGuard0();setSearched('');setAutoRegion(true);setData(null);setError('Your access changed. Sign in again or contact an authorized administrator.');setLoading(false);setMoreOpen(false);setToolsOpen(false);setFocusUrl(null);setLauncherOpen(false);setSettingsOpen(false);setPins([]);setNotice('');setAddOpen(false);setHistory([]);setHistoryEnabled(false);setNovaMode(false);setLinks({});setAboutUrl(null);setReportResult(null);setDark(false);setDiscover([]);setDiscoverOpen(false);setInfoPage(null);}});
  useSyncEffect(()=>{
const __bzEffectCurrent2=__bzEffectGuard2();
let active=true;void fetch('/api/region',{cache:'no-store',credentials:'same-origin'}).then(async r=>r.ok?await r.json():null).then((raw:{country?:unknown;source?:unknown}|null)=>{if(!active)return;let detected=validRegion(typeof raw?.country==='string'?raw.country:'');let source:RegionMeta['source']=raw?.source==='edge-ip'||raw?.source==='geoip'?raw.source:'unavailable';if(detected==='ALL'){const fallback=browserRegion();if(fallback!=='ALL'){detected=fallback;source='browser-locale';}}const meta:RegionMeta={country:detected,label:regionLabel(detected),source,auto:true};((value:Parameters<typeof setRegionMeta>[0])=>__bzEffectCurrent2()?setRegionMeta(value):undefined)(meta);const explicit=new URLSearchParams(window.location.search).has('country');let mode='auto';let savedCountry='ALL';try{mode=localStorage.getItem('bazaara-search-region-mode-v85')||'auto';savedCountry=validRegion(localStorage.getItem('bazaara-search-country-v85'));}catch{}if(mode==='manual'){((value:Parameters<typeof setAutoRegion>[0])=>__bzEffectCurrent2()?setAutoRegion(value):undefined)(false);if(!explicit){((value:Parameters<typeof setCountry>[0])=>__bzEffectCurrent2()?setCountry(value):undefined)(savedCountry);const state=readUrl();if(state.q)void search({...state,country:savedCountry},false);}}else if(!explicit&&detected!=='ALL'){((value:Parameters<typeof setCountry>[0])=>__bzEffectCurrent2()?setCountry(value):undefined)(detected);((value:Parameters<typeof setAutoRegion>[0])=>__bzEffectCurrent2()?setAutoRegion(value):undefined)(true);const state=readUrl();if(state.q)void search({...state,country:detected},false);}}).catch(()=>{if(!active)return;const fallback=browserRegion();((value:Parameters<typeof setRegionMeta>[0])=>__bzEffectCurrent2()?setRegionMeta(value):undefined)({country:fallback,label:regionLabel(fallback),source:fallback==='ALL'?'unavailable':'browser-locale',auto:true});let mode='auto';let savedCountry='ALL';try{mode=localStorage.getItem('bazaara-search-region-mode-v85')||'auto';savedCountry=validRegion(localStorage.getItem('bazaara-search-country-v85'));}catch{}if(mode==='manual'){((value:Parameters<typeof setAutoRegion>[0])=>__bzEffectCurrent2()?setAutoRegion(value):undefined)(false);((value:Parameters<typeof setCountry>[0])=>__bzEffectCurrent2()?setCountry(value):undefined)(savedCountry);}else if(fallback!=='ALL'){((value:Parameters<typeof setCountry>[0])=>__bzEffectCurrent2()?setCountry(value):undefined)(fallback);const state=readUrl();if(state.q)void search({...state,country:fallback},false);}});return()=>{active=false;};},[search],["account","platform"],{...({}),onAccessLost:()=>{__bzEffectGuard2();__bzEffectGuard1();__bzEffectGuard0();setSearched('');setAutoRegion(true);setData(null);setError('Your access changed. Sign in again or contact an authorized administrator.');setLoading(false);setMoreOpen(false);setToolsOpen(false);setFocusUrl(null);setLauncherOpen(false);setSettingsOpen(false);setPins([]);setNotice('');setAddOpen(false);setHistory([]);setHistoryEnabled(false);setNovaMode(false);setLinks({});setAboutUrl(null);setReportResult(null);setDark(false);setDiscover([]);setDiscoverOpen(false);setInfoPage(null);}});
  const results = data?.results || [];
  const selected = useMemo(() => results.find(r => r.url === focusUrl) || results[0] || null, [results, focusUrl]);
  const aboutResult = useMemo(() => results.find(r => r.url === aboutUrl) || null, [results, aboutUrl]);
  function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setShowSuggestions(false); void search({ q: query, category, safe, country }); }
  function tab(value: Category) { setNovaMode(false);setMoreOpen(false); setToolsOpen(false); setCategory(value); if (searched) void search({ q: searched, category: value, safe, country }); }
  function changeSource(value: SearchScope) {
    const previous = sourceRef.current; sourceRef.current = value; setSource(value); setShowSuggestions(false);
    if (previous === 'personal' && value !== 'personal') { void search({ q: '', category, safe, country, source: value }); setNotice('Private query cleared. Enter a new query to search public sources.'); }
    else if (searched) void search({ q: searched, category, safe, country, source: value });
  }
  function translatedResultUrl(text: string): string | undefined { if (!links.translate) return; try { const target = new URL(links.translate); target.searchParams.set('q', text.slice(0, 5000)); return target.href; } catch { return; } }
  function exploreResultWithNova(result: Result) { setNovaMode(true); void search({ q: result.title, category: 'all', safe, country }); }
  function save(result: Result) {
    const next = pins.some(p => p.url === result.url) ? pins.filter(p => p.url !== result.url) : [{ title: result.title, url: result.url, displayUrl: result.displayUrl }, ...pins].slice(0, 40);
    setPins(next); try { localStorage.setItem('bazaara-search-saved-v2', JSON.stringify(next)); } catch { setNotice('Browser storage is unavailable; saved links will not persist.'); }
  }
  async function share(value: string) { try { await navigator.clipboard.writeText(value); setNotice('Link copied.'); } catch { setNotice('Copy is unavailable in this browser.'); } }
  function openSettings(tab:'preferences'|'advanced'|'history'|'privacy') {setLauncherOpen(false);setAddOpen(false);setSettingsTab(tab);setSettingsOpen(true);}
  function changeTheme(next:boolean){setDark(next);try{localStorage.setItem('bazaara-search-theme-v5',next?'dark':'light');}catch{}}
  function changeSafety(next:Safety){setSafe(next);try{localStorage.setItem('bazaara-search-safety-v85',next);}catch{}if(searched)void search({q:searched,category,safe:next,country});}
  function changeAutoRegion(next:boolean){setAutoRegion(next);try{localStorage.setItem('bazaara-search-region-mode-v85',next?'auto':'manual');}catch{}if(next){const detected=regionMeta.country;setCountry(detected);if(searched)void search({q:searched,category,safe,country:detected});}}
  function changeCountry(next:string){setAutoRegion(false);setCountry(next);try{localStorage.setItem('bazaara-search-region-mode-v85','manual');localStorage.setItem('bazaara-search-country-v85',next);}catch{}if(searched)void search({q:searched,category,safe,country:next});}
  function clearBrowserPins(){setPins([]);try{localStorage.removeItem('bazaara-search-saved-v2');setNotice('Browser-saved results deleted.');}catch{setNotice('Could not clear browser storage.');}}
  function updatePrefs(value:SearchPreferences){setPrefs(value);try{localStorage.setItem(SEARCH_PREFS_KEY,JSON.stringify(value));setHistory(readHistory());}catch{setNotice('Browser settings cannot be saved in this session.');}}
  function toggleHistory(enabled:boolean){setHistoryEnabled(enabled);try{localStorage.setItem(HISTORY_OPTIN_KEY,enabled?'on':'off');}catch{setNotice('Browser storage unavailable; history consent cannot be saved.');setHistoryEnabled(false);}}
  function clearHistory(){setHistory([]);try{localStorage.removeItem(HISTORY_KEY);setNotice('Local search history cleared.');}catch{setNotice('Unable to clear browser storage.');}}
  function exportLocal(){try{exportLocalSearchData(history,pins,prefs);}catch{setNotice('Browser storage is unavailable; Search data could not be exported.');}}
  function removeLocalEntry(entry:HistoryEntry){try{setHistory(deleteHistoryEntry(entry));}catch{setNotice('Browser storage is unavailable; that history entry could not be deleted.');}}
  function removeLocalRange(from:number,to:number){try{setHistory(deleteHistoryRange(from,to));}catch{setNotice('The history date range could not be deleted. Check browser storage and try again.');}}
  function aiStudioUrl(){try{const value=process.env.NEXT_PUBLIC_BAZAARA_AI_STUDIO_URL; if(!value)return;const url=new URL(value);if(url.protocol==='https:'&&!url.username&&!url.password)return url.href;}catch{}return undefined;}
  const closeLauncher=useCallback(()=>setLauncherOpen(false),[]);
  const closeSettings=useCallback(()=>setSettingsOpen(false),[]);
  const hasQuery = searched.length > 0;
  const footerCountry = regionMeta.country === 'ALL' ? 'Region unavailable' : regionMeta.label;
  const correction=typeof data?.correctedQuery==='string'?data.correctedQuery:data?.correctedQuery?.query;
  function selectSuggestion(value:string){setShowSuggestions(false);setActiveSuggestion(-1);void search({q:value,category,safe,country});}
  function openDiscover(){setDiscoverOpen(true);setLauncherOpen(false);setSettingsOpen(false);}
  function askNova(){setNovaMode(true);setCategory('all');if(query.trim())void search({q:query,category:'all',safe,country});else{setNotice('Type your question, then choose Search to check sources with Nova.');input.current?.focus();}}
  return <div data-theme={dark?'dark':'light'} data-search-ui="v17" data-search-release="bazaara-search-v17" className={`bzs bzs-v5 bz11-search bz12-search bz13-search bz16-search bz82-google-nav ${!hasQuery ? 'bz84-home' : 'bz84-results bz12-results'}`} >
    <div className="bzs-shell">
      <header className="bzs-header">
        <a href="/" className="bzs-v5-brand" aria-label="BAZAARA Search home"><img src="/bazaara-ribbon-b.svg" width="28" height="28" alt=""/>Bazaara</a>
        <div className="bzs-header-actions">
          {!hasQuery && <button type="button" className="bz11-discover-trigger" onClick={openDiscover} aria-haspopup="dialog"><Icon name="spark" size={16}/>Discover</button>}
          {!hasQuery && category==='web' && links.bmail && <a className="bz84-head-link" href={links.bmail}>BMail</a>}
          {!hasQuery && category==='web' && <button type="button" className="bz84-head-link" onClick={()=>setCategory('images')}>Images</button>}
          {!hasQuery && category==='images' && <button type="button" className="bz84-head-link" onClick={()=>setCategory('web')}>Search</button>}
          {hasQuery && <button type="button" className="bz85-head-settings" aria-label="Search settings" title="Search settings" onClick={()=>openSettings('preferences')}><Icon name="filter" size={20}/></button>}
          <button type="button" className="bzs-v5-apps" aria-label="BAZAARA apps" aria-expanded={launcherOpen} aria-haspopup="dialog" onClick={()=>{setLauncherOpen(v=>!v);setSettingsOpen(false);}}><Icon name="grid" size={20}/></button>
          {links.bazid?<a className="bz11-sign-in" href={links.bazid+'account'} aria-label="Sign in with BazID">Sign in</a>:<button type="button" className="bz11-sign-in" aria-label="BazID account settings" onClick={()=>openSettings('privacy')}>Sign in</button>}
        </div>
      </header>
      <main className="bzs-main">
        {(screen==='Home'||screen==='Search')&&<>
        <div className={`bzs-intro ${hasQuery ? 'bzs-intro-compact' : ''}`}><div><h1 aria-label={hasQuery?'Search':'Bazaara Search'}>{hasQuery ? 'Search' : <span className="bz11-wordmark">Bazaara<span>.</span></span>}</h1>{!hasQuery && category==='images' && <span className="bz84-product-label">images</span>}</div>{!hasQuery&&<p className="bz11-brand-caption">A world of possibilities.</p>}</div>
        <section className="bzs-search-area" aria-label={category==='images'?'Search images':'Search the web'}>
          <form className="bzs-search-form" onSubmit={submit} role="search">
            {!hasQuery && category==='web' ? <button className="bz84-add" type="button" aria-label="Add image, document or AI tool" title="Add to Search" onClick={()=>{setAddOpen(true);setShowSuggestions(false);}}>+</button> : <Icon name="search" size={24}/>}
            <input ref={input} value={query} role="combobox" aria-autocomplete="list" aria-expanded={suggestionsVisible} aria-controls={suggestionsVisible?'search-suggestions':undefined} aria-activedescendant={suggestionsVisible&&activeSuggestion>=0?`search-suggestions-${activeSuggestion}`:undefined} onFocus={()=>setShowSuggestions(true)} onBlur={()=>window.setTimeout(()=>setShowSuggestions(false),175)} onKeyDown={event=>{if(event.key==='Escape'){setShowSuggestions(false);setActiveSuggestion(-1);}if(suggestionsVisible&&(event.key==='ArrowDown'||event.key==='ArrowUp')){event.preventDefault();setActiveSuggestion(value=>event.key==='ArrowDown'?(value+1)%suggestions.length:(value<=0?suggestions.length-1:value-1));}if(event.key==='Enter'&&suggestionsVisible&&activeSuggestion>=0){event.preventDefault();const selected=suggestions[activeSuggestion];if(selected)selectSuggestion(selected.query);}}} onPaste={e=>{const file=Array.from(e.clipboardData.files).find(f=>f.type.startsWith('image/'));if(file){e.preventDefault();chooseLensFile(file);setLensOpen(true);setShowSuggestions(false);}}} onChange={e => {setQuery(e.target.value);setShowSuggestions(true);}} placeholder={category==='images'?'Search images':'Search the web'} aria-label={category==='images'?'Search images':'Search the web'} name="q" maxLength={200} autoComplete="off" spellCheck={false} enterKeyHint="search"/>
            {query && <button className="bzs-clear" type="button" title="Clear input" aria-label="Clear input" onClick={() => { setQuery(''); input.current?.focus(); }}><Icon name="x" size={18}/></button>}
            <button className="bzs-voice" type="button" aria-label="Voice search" title="Voice search" onClick={voiceSearch}><Icon name="mic" size={23}/></button>
            <button className="bzs-camera" type="button" aria-label="Search with BazLens" title="Search with an image" onClick={()=>{setLensOpen(true);}}><SearchLensIcon size={26}/></button>
            {!hasQuery && category==='web' && <button className="bz84-ai-chip" type="button" onClick={askNova}><Icon name="spark" size={17}/> Nova</button>}
            {hasQuery && <button className="bzs-go" type="submit" aria-label="Search" disabled={loading}><Icon name="search" size={21}/></button>}
          </form>
          {suggestionsVisible&&<SearchSuggestionList id="search-suggestions" items={suggestions} activeIndex={activeSuggestion} onSelect={selectSuggestion} onActiveIndexChange={setActiveSuggestion}/>}
          {prefs.incognito&&<p className="bz15-private-notice"><Icon name="shield" size={15}/>Private search · searches stay out of local history and suggestions.</p>}
          {hasQuery && <div className="bzs-toolbar bz82-toolbar"><div className="bzs-tabs bz82-search-nav" role="tablist" aria-label="Search category"><button className={novaMode?'bzs-tab-active':'bzs-v5-ai'} role="tab" aria-selected={novaMode} type="button" onClick={()=>{setNovaMode(true);setCategory('all');if(category!=='all')void search({q:searched,category:'all',safe,country});}}>Nova</button>{TABS.map(t => <button key={t.id} role="tab" aria-selected={!novaMode&&(category===t.id||(t.id==='all'&&category==='web'))} className={!novaMode&&(category===t.id||(t.id==='all'&&category==='web'))?'bzs-tab-active':''} onClick={() => tab(t.id)}>{t.label}</button>)}<div className="bz82-nav-menu"><button type="button" className={moreOpen?'bz82-nav-trigger is-open':'bz82-nav-trigger'} aria-expanded={moreOpen} aria-haspopup="menu" onClick={()=>{setMoreOpen(v=>!v);setToolsOpen(false);}}>More <Icon name="chevron" size={13}/></button>{moreOpen&&<div className="bz82-menu" role="menu">{(['web','shopping','places','maps','books'] as Category[]).map(value=><button key={value} type="button" role="menuitem" onClick={()=>tab(value)}>{value==='web'?'Web':value==='places'?'Places':value.charAt(0).toUpperCase()+value.slice(1)}</button>)}</div>}</div><div className="bz82-nav-menu"><button type="button" className={toolsOpen?'bz82-nav-trigger is-open':'bz82-nav-trigger'} aria-expanded={toolsOpen} onClick={()=>{setToolsOpen(v=>!v);setMoreOpen(false);}}>Tools <Icon name="chevron" size={13}/></button></div></div></div>}
          {hasQuery&&toolsOpen&&<div className="bz15-tools"><label>SafeSearch<select aria-label="SafeSearch" value={safe} onChange={e=>changeSafety(e.target.value as Safety)}><option value="strict">Strict</option><option value="moderate">Moderate</option><option value="off">Off</option></select></label><SearchRefinements value={filters} category={category} onChange={value=>{filterRef.current=value;setFilters(value);void search({q:searched,category,safe,country,filters:value});}}/></div>}
          <SearchSourceControls value={source} onChange={changeSource} personalSignInUrl={links.bazid}/>
        </section>
        {!hasQuery && <section className="bz84-home-actions" aria-label="Search actions">
          <div className="bz10-action-chips">
            <button type="button" onClick={()=>{setCategory('images');input.current?.focus();}}><Icon name="image" size={18}/>Search images</button>
            <button type="button" onClick={()=>{setAddOpen(true);setShowSuggestions(false);}}><Icon name="copy" size={18}/>Ask about files</button>
            <button type="button" onClick={()=>{setAddOpen(true);setShowSuggestions(false);}}><Icon name="spark" size={18}/>Brainstorm</button>
            <button type="button" onClick={()=>{const prompts=['Architecture inspired by nature','Hidden wonders of the ocean','The history of African art','How stars are born'];const q=prompts[Math.floor(Math.random()*prompts.length)]!;void search({q,category:'web',safe,country});}}><Icon name="arrow" size={18}/>Surprise me</button>
          </div>
          {regionalLanguages(regionMeta.country).length>0 && <p className="bz84-languages"><span>Bazaara offered in:</span>{regionalLanguages(regionMeta.country).map(language=>links.translate?<a key={language} href={links.translate} title={`Open BAZAARA Translate for ${language}`}>{language}</a>:<span key={language}>{language}</span>)}</p>}
        </section>}
        {hasQuery && screen==='Search' && <section className="bzs-response" aria-live="polite" aria-busy={loading}>
          <div className="bzs-results-heading"><span>{loading?'Finding sources…':error?'Search could not complete':data?`${results.length} results on this page`:'Preparing results'}</span><button type="button" disabled={source==='personal'} onClick={() => void share(window.location.href)} title={source==='personal'?'Private searches are not included in shared links.':undefined}><Icon name="copy" size={14}/> Copy search link</button></div>
          {speech.speaking&&<div className="bz15-playback" role="status"><span>Reading aloud</span><button type="button" onClick={speech.stopSpeaking}>Stop reading</button></div>}
          {speech.speechError&&<p className="bz15-filter-error" role="alert">{speech.speechError}</p>}
          {!loading&&correction&&correction!==searched&&<p className="bz15-correction">Did you mean <button type="button" onClick={()=>void search({q:correction,category,safe,country})}>{correction}</button>?</p>}
          {!loading&&data?.quickAnswer&&<SearchQuickAnswer answer={data.quickAnswer}/>}
          {novaMode&&<label className="bz15-mode-selector">Answer style<select value={overviewMode} onChange={event=>setOverviewMode(event.target.value as OverviewMode)}><option value="quick">Quick</option><option value="overview">Overview</option><option value="deep">Deep · requires research service</option><option value="research">Research · requires research service</option></select></label>}
          {novaMode&&(prefs.novaAnswers===false||prefs.incognito)&&<SearchCapabilities label="Nova overviews are paused" message={prefs.incognito?'Turn off Private Search to request an overview.':'Enable Nova overviews in Settings to request one.'}/>}
          {(category==='web'||category==='all')&&<SearchOverview query={searched} country={country} safe={safe} source={source} language={prefs.language} mode={overviewMode} enabled={!loading&&!error&&prefs.novaAnswers!==false&&!prefs.incognito&&source!=='personal'} newTab={prefs.newTab} onSearch={q=>void search({q,category,safe,country})} onSpeak={speakExcerpt} showUnavailable={novaMode}/>}
          {!loading&&data?.available===false&&<SearchCapabilities label="This search source is not connected" message={data.reason||data.message||'This category requires a connected source before it can return results.'}/>}
          {!loading&&data&&[...(data.notices||[]),...(data.warnings||[])].map((message,index)=><p className="bz15-evidence-note" key={index}>{message}</p>)}
          {loading && <div className="bzs-loading" role="status">{[1,2,3].map(n=><div key={n}><span/><span/><span/></div>)}</div>}
          {!loading && error && <div className="bzs-error" role="alert"><span className="bzs-error-icon">!</span><h2>{error.code==='BAZID_SIGN_IN_REQUIRED'?'Sign in with BazID':error.code==='PROVIDER_NOT_CONFIGURED'?'Search provider not yet connected':'Search is temporarily unavailable'}</h2><p>{error.message}</p><button type="button" onClick={()=>void search({q:searched,category,safe,country,page})}>Try again <Icon name="arrow" size={16}/></button></div>}
          {!loading && data && data.available!==false && results.length===0 && !data.quickAnswer && <div className="bzs-error"><h2>No matching sources</h2><p>Try fewer words, clear your filters, or choose another connected source. Bazaara can search only content in its permitted index and connected services.</p><button type="button" onClick={()=>{filterRef.current={...SEARCH_REFINEMENT_DEFAULTS};void search({q:searched,category,safe,country,filters:filterRef.current});}}>Clear filters</button></div>}
          {!loading && data && results.length>0 && <div className="bzs-columns"><div className="bzs-result-column">
            {category==='images' && !thumbnails && <div className="bzs-image-privacy"><Icon name="shield" size={18}/> Image previews are loaded from provider-supplied HTTPS sources.</div>}
            <div className={category==='images'?'bzs-result-grid':'bzs-result-list'}>{results.map((r,index)=><article className={selected?.url===r.url?'bzs-result bzs-result-focused':'bzs-result'} key={`${r.url}-${index}`}>
              {category==='images' && <div className="bzs-result-image">{source!=='personal' && thumbnails && r.thumbnail?<img src={r.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer"/>:<Icon name="image" size={36}/>}</div>}
              <div className="bzs-result-body"><div className="bzs-result-domain"><span className="bzs-domain-dot">{r.displayUrl[0]?.toUpperCase()}</span><span className="bz12-source-address"><strong className="bz12-source-name">{r.displayUrl}</strong><small className="bz12-source-url">{r.url.replace(/^https?:\/\//, '').slice(0,110)}</small></span>{r.age&&<span>· {r.age}</span>}</div><a className="bzs-result-title" href={r.url} target={prefs.newTab?"_blank":"_self"} rel="noopener noreferrer" referrerPolicy="no-referrer">{r.title}</a><p>{r.description}</p><SearchResultMetadata result={r} newTab={prefs.newTab}/>{source!=='personal'&&<div className="bz16-result-context">{translatedResultUrl(`${r.title}. ${r.description}`)&&<a href={translatedResultUrl(`${r.title}. ${r.description}`)} referrerPolicy="no-referrer">Translate excerpt <Icon name="external" size={13}/></a>}<button type="button" onClick={()=>exploreResultWithNova(r)}><Icon name="spark" size={14}/> Explore with Nova</button></div>}<div className="bzs-result-actions"><button type="button" onClick={()=>setFocusUrl(r.url)}><Icon name="layout" size={14}/> Focus</button><button type="button" onClick={()=>setAboutUrl(r.url)}>About result</button>{source!=='personal'&&<button type="button" onClick={()=>setReportResult({url:r.url,title:r.title})}>Report</button>}<button type="button" onClick={()=>save(r)} aria-pressed={pins.some(p=>p.url===r.url)}><Icon name={pins.some(p=>p.url===r.url)?'check':'bookmark'} size={14}/>{pins.some(p=>p.url===r.url)?'Saved':'Save'}</button><button type="button" onClick={()=>void share(r.url)}><Icon name="copy" size={14}/> Copy</button>{prefs.spokenAnswers&&<button type="button" onClick={()=>speakExcerpt(`${r.title}. ${r.description}`)} aria-label={`Read aloud ${r.title}`}><Icon name="mic" size={14}/> Listen</button>}</div></div></article>)}</div>
            {(data.hasMore||page>1)&&category!=='images'&&<div className="bzs-pagination"><button disabled={page<=1} onClick={()=>{void search({q:searched,category,safe,country,page:page-1});window.scrollTo({top:0,behavior:'smooth'});}}>Previous</button><span>Page {page}</span><button disabled={!data.hasMore||page>=10} onClick={()=>{void search({q:searched,category,safe,country,page:page+1});window.scrollTo({top:0,behavior:'smooth'});}}>Next page <Icon name="arrow" size={15}/></button></div>}
            <SearchRelatedQueries queries={data.relatedQueries||[]} onSearch={q=>void search({q,category,safe,country})}/>
            <p className="bzs-provider">Results via {data.provider}. {data.privacy?.notice || 'Open the original source for complete context.'}</p>
          </div>{category!=='images'&&<aside className="bzs-insight"><div className="bzs-insight-header"><span>EXPLORE THIS SOURCE</span><Icon name="spark" size={17}/></div>{selected && <><span className="bzs-insight-logo">{selected.displayUrl[0]?.toUpperCase()}</span><h2>{selected.title}</h2><div className="bzs-insight-domain">{selected.displayUrl}</div><p>{selected.description||'Open this source to learn more.'}</p><a href={selected.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="bzs-insight-open">Read original source <Icon name="external" size={15}/></a></>}
            <div className="bzs-insight-divider"/><h3>Compare sources</h3><p className="bzs-insight-help">Select a result to inspect its published excerpt. Compare information using the original pages.</p>{results.filter(r=>r.url!==selected?.url).slice(0,4).map(r=><button key={r.url} type="button" className="bzs-compare" onClick={()=>setFocusUrl(r.url)}><span className="bzs-domain-dot">{r.displayUrl[0]?.toUpperCase()}</span><span>{r.title}<small>{r.displayUrl}</small></span><Icon name="chevron" size={15}/></button>)}
            <div className="bzs-insight-foot"><Icon name="shield" size={18}/> Source context only. No invented summaries, statistics or ratings.</div>
          </aside>}</div>}
        </section>}
        </>}
        {screen==='Notifications'&&<section className="bzs-v5-page"><h1>Notifications</h1><p>Notifications are not enabled yet. No alerts will be fabricated.</p></section>}
        {screen==='Activity'&&<section className="bzs-v5-page bz86-activity"><h1>Activity</h1><div className="bz86-activity-bar"><p>Local browser history: {historyEnabled?'On':'Off'} · {history.length} entries</p><button type="button" onClick={()=>openSettings('history')}>Manage history & export</button></div>{historyEnabled&&history.slice(0,10).map(h=><button className="bz86-activity-item" type="button" key={`${h.q}-${h.at}`} onClick={()=>void search({q:h.q,category:h.category,safe,country})}>{h.q}<small>{new Date(h.at).toLocaleString()}</small></button>)}<h2>Links saved in this browser</h2>{pins.length?pins.map(p=><a key={p.url} href={p.url} target={prefs.newTab?'_blank':'_self'} rel="noopener noreferrer">{p.title} ↗</a>):<p>No saved links yet.</p>}</section>}

        {aboutResult&&<SearchDialog open={!!aboutResult} title="About this result" eyebrow="SOURCE CONTEXT" onClose={()=>setAboutUrl(null)}><h3>{aboutResult.displayUrl}</h3><p>{aboutResult.description||'No source excerpt was returned for this result.'}</p><SearchResultMetadata result={aboutResult} newTab={prefs.newTab}/><dl className="bz15-about-details"><div><dt>Destination</dt><dd>{aboutResult.displayUrl}</dd></div><div><dt>Result type</dt><dd>{aboutResult.category||category}</dd></div><div><dt>Search source</dt><dd>{data?.provider||'Connected search service'}</dd></div></dl><a className="bz11-dialog-action" href={aboutResult.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Open original source ↗</a><p className="bz15-evidence-note">Details come from the source and search service. Open the original page for complete context.</p></SearchDialog>}
        {voiceOpen&&<SearchDialog open={voiceOpen} title={voiceStarting?'Starting microphone…':voiceListening?'Listening…':voiceTranscript?'Review your search':'Speak your search'} eyebrow="VOICE SEARCH" onClose={closeVoice}>
          <div className={voiceListening?'bz8-voice-orb is-listening':'bz8-voice-orb'}><span><Icon name="mic" size={34}/></span><i/><i/><i/></div>
          <label className="bz15-voice-input">Your words<input aria-label="Voice transcript" value={voiceTranscript} maxLength={200} disabled={voiceListening||voiceStarting} onChange={event=>speech.updateVoiceTranscript(event.target.value)} placeholder="Say a word, place, question or topic"/></label>
          {voiceError&&<p className="bz15-filter-error" role="alert">{voiceError}</p>}
          <div className="bz8-voice-actions">{voiceListening||voiceStarting?<button type="button" onClick={speech.stopVoice}>Stop listening</button>:<button type="button" onClick={voiceSearch}>Listen again</button>}<button type="button" className="bz8-primary" disabled={!voiceTranscript.trim()||voiceListening||voiceStarting} onClick={submitVoice}>Search</button></div>
          <p className="bz15-evidence-note">Language: {speech.language}. Your browser or device handles speech recognition and may send audio to its speech service. Bazaara does not record or store this microphone audio.</p>
        </SearchDialog>}
        {lensOpen&&<SearchDialog open={lensOpen} title="Search any image with BazLens" eyebrow="BAZLENS" onClose={closeLens}><div className="bz8-search-lens bz15-lens-body"><p>Drop an image, upload a file or import an HTTPS image link.</p><input ref={lensInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={e=>chooseLensFile(e.target.files?.[0])}/><div className={lensFile?'bz8-lens-drop has-image':'bz8-lens-drop'} onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();chooseLensFile(e.dataTransfer.files?.[0]);}}>{lensPreview?<img src={lensPreview} alt="Selected visual search image"/>:<><span className="bz8-lens-upload-icon"><Icon name="image" size={34}/></span><strong>Drag an image here</strong><span>or</span><button type="button" onClick={()=>lensInput.current?.click()}>Upload a file</button><small>PNG, JPEG, WebP or GIF · up to 8 MB</small></>}</div><div className="bz8-lens-or"><span/>OR<span/></div><div className="bz8-lens-url"><input type="url" value={lensUrl} onChange={e=>setLensUrl(e.target.value)} placeholder="Paste image link" aria-label="Image URL"/><button type="button" disabled={!lensUrl.trim()||lensImporting||lensLoading} onClick={()=>void importLensUrl()}>{lensImporting?'Importing…':'Import'}</button></div><div className="bz8-lens-mode-row" role="tablist" aria-label="BazLens mode"><button role="tab" aria-selected={lensMode==='similar'} onClick={()=>setLensMode('similar')}>Visual search</button><button role="tab" aria-selected={lensMode==='text'} onClick={()=>setLensMode('text')}>Text</button><button role="tab" aria-selected={lensMode==='objects'} onClick={()=>setLensMode('objects')}>Shopping & objects</button></div>{lensError&&<p className="bz8-lens-error" role="alert">{lensError}</p>}{lensResult&&<div className="bz8-lens-mini-results">{lensResult.text&&<><p><strong>Recognized text</strong>{lensResult.text.slice(0,420)}</p><div className="bz16-result-context">{translatedResultUrl(lensResult.text)&&<a href={translatedResultUrl(lensResult.text)} referrerPolicy="no-referrer">Translate recognized text <Icon name="external" size={13}/></a>}<button type="button" onClick={()=>{closeLens();void search({q:lensResult.text.slice(0,200),category:'web',safe,country});}}>Search recognized text</button></div></>}{lensResult.labels.length>0&&<div>{lensResult.labels.slice(0,8).map(x=><button key={x} onClick={()=>{setQuery(x);closeLens();void search({q:x,category:'web',safe,country});}}>{x}</button>)}</div>}{lensResult.matches.filter(m=>{try{const u=new URL(m.url);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password;}catch{return false;}}).slice(0,3).map(m=><a href={m.url} key={m.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{m.title} ↗</a>)}</div>}<div className="bz8-lens-footer"><button type="button" onClick={clearLens}>Clear</button>{links.bazlens&&<a href={links.bazlens}>Open full BazLens ↗</a>}<button type="button" className="bz8-primary" disabled={!lensFile||lensLoading||lensImporting} onClick={()=>void analyzeLens()}>{lensLoading?'Analyzing…':'Search image'}</button></div><small className="bz8-lens-privacy">Images are sent only when you press Search image. BazLens provider configuration determines analysis availability.</small></div></SearchDialog>}
      </main>
      {!hasQuery && <footer className="bz11-footer">
        <div className="bz11-footer-country">{footerCountry}</div>
        <button type="button" className="bz11-footer-discover" onClick={openDiscover}><Icon name="spark" size={16}/><span>Discover, create, and do more with Bazaara</span><Icon name="arrow" size={15}/></button>
        <div className="bz11-footer-links"><nav aria-label="About Bazaara"><a href="/about">About</a><button type="button" onClick={()=>setInfoPage('advertising')}>Advertising</button>{links.business&&<a href={links.business}>Business</a>}<button type="button" onClick={()=>setInfoPage('how')}>How Search works</button><a href="/webmaster">Webmaster</a></nav><nav aria-label="Search preferences"><a href="/search-data">Privacy</a><a href="/policies">Policies</a><button type="button" onClick={()=>openSettings('preferences')}>Settings</button></nav></div>
      </footer>}
      <nav className="bzs-v5-bottom" aria-label="Search navigation">{(['Home','Search','Notifications','Activity'] as const).map(t=><button type="button" key={t} aria-current={screen===t?'page':undefined} onClick={()=>{if(t==='Home'){void search({q:'',category:'web',safe,country});}else{setScreen(t);if(t==='Search')input.current?.focus();}window.scrollTo({top:0});}}><span><Icon name={t==='Home'?'home':t==='Search'?'search':t==='Notifications'?'bell':'clock'} size={22}/></span><small>{t}</small></button>)}</nav>
    </div>
    <SearchDialog open={discoverOpen} title="Discover Bazaara" eyebrow="EXPLORE SOMETHING NEW" onClose={()=>setDiscoverOpen(false)}>
      <p className="bz11-dialog-lead">Follow your curiosity. Your next discovery is a click away.</p>
      <div className="bz11-discover-shortcuts"><button type="button" onClick={()=>{setDiscoverOpen(false);setAddOpen(true);}}><Icon name="spark" size={22}/><span>Nova<small>Create and brainstorm</small></span></button><button type="button" onClick={()=>{setDiscoverOpen(false);setLensOpen(true);}}><Icon name="camera" size={22}/><span>BazLens<small>Search what you see</small></span></button>{links.news&&<a href={links.news}><Icon name="news" size={22}/><span>News<small>Explore current stories</small></span></a>}{links.bmap&&<a href={links.bmap}><Icon name="map" size={22}/><span>BMap<small>Find your next destination</small></span></a>}</div>
      <SearchMoments onSearch={q=>{setDiscoverOpen(false);void search({q,category:'web',safe,country});}}/>
      {discover.length>0&&<section className="bz11-discover-stories" aria-label="Current stories"><h3>In the news</h3>{discover.map(article=><a key={article.url} href={article.url} target="_blank" rel="noopener noreferrer"><strong>{article.title}</strong><small>{article.source}</small><Icon name="external" size={15}/></a>)}</section>}
    </SearchDialog>
    <SearchDialog open={infoPage!==null} title={infoPage==='advertising'?'Business on Bazaara':'How Search works'} onClose={()=>setInfoPage(null)}>
      {infoPage==='advertising'&&<><p className="bz11-dialog-lead">Bring your business to Bazaara.</p><p>Explore the Business app for your listings and business tools. This Search page does not currently display paid advertisements.</p>{links.business&&<a className="bz11-dialog-action" href={links.business}>Open Business<Icon name="external" size={16}/></a>}</>}
      {infoPage==='how'&&<><p className="bz11-dialog-lead">Your query. Original sources.</p><p>Search sends your query to the connected search service and displays the returned web, image, or news results. Open a result to read the original source.</p><p>Use voice input, search an image with BazLens, or insert an excerpt from a text file. Search history stays off until you enable it in Settings.</p><a className="bz11-dialog-action" href="/search-data">How your data is handled<Icon name="arrow" size={16}/></a></>}
    </SearchDialog>
    <ReportResultDialog open={reportResult!==null} result={reportResult} onClose={()=>setReportResult(null)}/>
    <SearchAppLauncher open={launcherOpen} onClose={closeLauncher}/><SearchInputTools open={addOpen} onClose={()=>setAddOpen(false)} onLens={()=>{setLensOpen(true);}} onInsert={text=>{setQuery(text);setShowSuggestions(false);window.setTimeout(()=>input.current?.focus(),0);}} aiStudioHref={aiStudioUrl()}/>
    <SearchSettingsPanel open={settingsOpen} initialTab={settingsTab} onClose={closeSettings} dark={dark} onDarkChange={changeTheme} safe={safe} onSafeChange={changeSafety} country={country} onCountryChange={changeCountry} autoRegion={autoRegion} onAutoRegionChange={changeAutoRegion} regionInfo={regionMeta} savedCount={pins.length} onClearSaved={clearBrowserPins} bazidHref={links.bazid?`${links.bazid}account`:undefined} prefs={prefs} onPrefsChange={updatePrefs} historyEnabled={historyEnabled} onHistoryEnabledChange={toggleHistory} history={history} onClearHistory={clearHistory} onDeleteHistoryEntry={removeLocalEntry} onDeleteHistoryRange={removeLocalRange} onExport={exportLocal} onAdvancedSearch={value=>{setQuery(value);setScreen('Home');input.current?.focus();}}/>
    {notice && <div className="bzs-toast" role="status">{notice}<button type="button" aria-label="Dismiss" onClick={()=>setNotice('')}><Icon name="x" size={15}/></button></div>}
  </div>;
}

/* BAZAARA_PLATFORM_SYNC_ACCESS_V1 */
