export type HistoryCategory = 'web'|'all'|'images'|'videos'|'news'|'shopping'|'places'|'maps'|'books';
export type HistoryEntry = { q: string; category: HistoryCategory; at: number };
export const HISTORY_KEY = 'bazaara-search-local-history-v86';
export const HISTORY_OPTIN_KEY = 'bazaara-search-history-optin-v86';
export const SEARCH_PREFS_KEY = 'bazaara-search-preferences-v86';
export const HISTORY_CATEGORIES: readonly HistoryCategory[] = ['web','all','images','videos','news','shopping','places','maps','books'];
export const HISTORY_RETENTION_DAYS = [0,7,30,90,180,365] as const;
export type HistoryRetentionDays = typeof HISTORY_RETENTION_DAYS[number];
export type SearchPreferences = {
  language: string; newTab: boolean; suggestions: boolean; spokenAnswers: boolean;
  /** Suppresses browser history recording; it does not hide requests from servers. */
  incognito?: boolean;
  /** Zero keeps entries until cleared; finite periods are pruned when Search reads history. */
  historyRetentionDays?: HistoryRetentionDays;
  speechRate?: number;
  novaAnswers?: boolean;
};
export const DEFAULT_SEARCH_PREFS: SearchPreferences = {
  language: 'auto', newTab: true, suggestions: true, spokenAnswers: false,
  incognito: false, historyRetentionDays: 0, speechRate: 1, novaAnswers: true,
};
function validHistoryEntry(value: unknown): value is HistoryEntry {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Partial<HistoryEntry>;
  return typeof entry.q === 'string' && !!entry.q.trim() && entry.q.length <= 200 &&
    HISTORY_CATEGORIES.includes(entry.category as HistoryCategory) && typeof entry.at === 'number' &&
    Number.isFinite(entry.at) && entry.at > 0;
}
function storeHistory(history: HistoryEntry[]): HistoryEntry[] {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  return history;
}
export function readHistory(): HistoryEntry[] {
  try {const val:unknown = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    if (!Array.isArray(val)) return [];
    const retention = readPrefs().historyRetentionDays || 0;
    const cutoff = retention ? Date.now() - retention * 86400000 : 0;
    const filtered = val.filter(validHistoryEntry).filter(entry => entry.at >= cutoff)
      .sort((a,b) => b.at - a.at).slice(0,80);
    if (JSON.stringify(filtered) !== JSON.stringify(val)) {
      try { storeHistory(filtered); } catch { /* A read-only browser still receives a filtered view. */ }
    }
    return filtered;
  }catch{return [];}
}
export function recordHistory(entry: HistoryEntry): HistoryEntry[] {
  const existing = readHistory();
  try {
    if (localStorage.getItem(HISTORY_OPTIN_KEY) !== 'on' || readPrefs().incognito || !validHistoryEntry(entry)) return existing;
    const normalized = { q: entry.q.trim().replace(/\s+/g,' '), category: entry.category, at: entry.at };
    const next=[normalized,...existing.filter(value=>!(value.q.toLowerCase()===normalized.q.toLowerCase()&&value.category===normalized.category))].slice(0,80);
    storeHistory(next);
    return next;
  } catch { return existing; }
}
/** Exact-entry deletion; duplicate terms in other categories or at other times remain. */
export function deleteHistoryEntry(entry: HistoryEntry): HistoryEntry[] {
  return storeHistory(readHistory().filter(value => !(value.q === entry.q && value.category === entry.category && value.at === entry.at)));
}
/** Inclusive timestamps; callers can supply local-day boundaries from date inputs. */
export function deleteHistoryRange(from: number, to: number): HistoryEntry[] {
  if (!Number.isFinite(from) || !Number.isFinite(to) || from < 0 || to < from) throw new Error('Choose a valid history date range.');
  return storeHistory(readHistory().filter(entry => entry.at < from || entry.at > to));
}
export function clearLocalHistory(): HistoryEntry[] {
  localStorage.removeItem(HISTORY_KEY);
  return [];
}
export function readPrefs(): SearchPreferences {
  try {const raw:unknown=JSON.parse(localStorage.getItem(SEARCH_PREFS_KEY)||'null');
    if(!raw||typeof raw!=='object')return {...DEFAULT_SEARCH_PREFS};
    const value=raw as Partial<SearchPreferences>;
    let language='auto';
    if (typeof value.language === 'string' && value.language !== 'auto') {
      try {language = Intl.getCanonicalLocales(value.language)[0] || 'auto';} catch { /* Ignore malformed stored language tags. */ }
    }
    return {language,
      newTab:typeof value.newTab==='boolean'?value.newTab:true,
      suggestions:typeof value.suggestions==='boolean'?value.suggestions:true,
      spokenAnswers:typeof value.spokenAnswers==='boolean'?value.spokenAnswers:false,
      incognito:typeof value.incognito==='boolean'?value.incognito:false,
      novaAnswers:typeof value.novaAnswers==='boolean'?value.novaAnswers:true,
      historyRetentionDays:HISTORY_RETENTION_DAYS.includes(value.historyRetentionDays as HistoryRetentionDays)?value.historyRetentionDays:0,
      speechRate:typeof value.speechRate==='number' && Number.isFinite(value.speechRate)?Math.max(0.5,Math.min(2,value.speechRate)):1};
  }catch{return {...DEFAULT_SEARCH_PREFS};}
}
export function exportLocalSearchData(history:HistoryEntry[],pins:unknown,prefs:SearchPreferences):void{
  const payload={version:2,exportedAt:new Date().toISOString(),scope:'This browser only; not BazID or search-provider data.',history,savedLinks:pins,preferences:prefs,
    historyPolicy:{optIn:localStorage.getItem(HISTORY_OPTIN_KEY)==='on',privateSearch:prefs.incognito===true,retentionDays:prefs.historyRetentionDays||0,
      pruning:'Expired entries are removed when Search reads local history. No server-side retention or deletion is implied.'}};
  const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=url;link.download='bazaara-search-local-data.json';
  document.body.appendChild(link);link.click();link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),2500);
}
