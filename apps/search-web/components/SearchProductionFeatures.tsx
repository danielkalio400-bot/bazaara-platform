'use client';

import { Fragment, useEffect, useId, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import '../app/search-production-v15.css';
import type { SearchScope } from './SearchSourceControls';
/* BAZAARA_PLATFORM_SYNC_EFFECTS_V1 */
import {useSyncEffect,useSyncGuard} from "../../../packages/platform-sync/src/react";


type Safety = 'off' | 'moderate' | 'strict';
export type OverviewMode = 'quick' | 'overview' | 'deep' | 'research';
export type SearchQuickAnswerData = {
  type: 'calculator' | 'unit' | 'time'; title: string; value: string; detail: string;
  source: 'bazaara_calculation' | 'iana_time_zone'; retrievedAt: string;
};
export type SearchRefinementValues = {
  sort: 'relevance' | 'date'; site: string; filetype: string; after: string; before: string;
  language: string; imageSize: string; imageOrientation: string; imageType: string;
};
export const SEARCH_REFINEMENT_DEFAULTS: SearchRefinementValues = {
  sort: 'relevance', site: '', filetype: '', after: '', before: '', language: '',
  imageSize: '', imageOrientation: '', imageType: '',
};
export type SearchSuggestion = { query: string; label: string; source: 'history' | 'index' | 'trending' | 'entity' | 'ecosystem' };
type OverviewSource = {
  id: number; url: string; title: string; publisher: string; passage: string;
  source: string; retrievedAt?: string; publishedAt?: string;
};
type OverviewSection = { text: string; citations: number[] };
type OverviewData = {
  available: boolean; mode: 'source-excerpts' | 'generated'; answer: string;
  sources: OverviewSource[]; sections: OverviewSection[]; followUps: string[]; notice: string;
};

function safeHttpUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
function cleanString(value: unknown, limit: number): string {
  return typeof value === 'string' ? value.trim().slice(0, limit) : '';
}
function stringQueries(value: unknown, maximum = 8): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map(item => cleanString(item, 200)).filter(Boolean))].slice(0, maximum);
}
function Spark() {
  return <svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m12 2 2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5Z"/></svg>;
}
function Chevron({ open = false }: { open?: boolean }) {
  return <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d={open ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'}/></svg>;
}
function SearchIcon() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg>;
}

function readOverview(raw: unknown): OverviewData | null {
  if (!raw || typeof raw !== 'object') return null;
  const body = raw as Record<string, unknown>;
  if (body.available !== true || !Array.isArray(body.sources)) return null;
  const sources: OverviewSource[] = [];
  body.sources.slice(0, 12).forEach((item, index) => {
    if (!item || typeof item !== 'object') return;
    const source = item as Record<string, unknown>;
    const url = safeHttpUrl(source.url);
    const title = cleanString(source.title, 250);
    if (!url || !title) return;
    sources.push({
      // Citations retain the API's position even if an invalid source is discarded.
      id: index + 1, url, title, publisher: cleanString(source.publisher, 120) || new URL(url).hostname.replace(/^www\./, ''),
      passage: cleanString(source.passage, 1500), source: cleanString(source.source, 80) || 'published-source',
      retrievedAt: cleanString(source.retrievedAt, 50) || undefined,
      publishedAt: cleanString(source.publishedAt, 50) || undefined,
    });
  });
  if (!sources.length) return null;
  const validCitations = new Set(sources.map(source => source.id));
  const sections: OverviewSection[] = [];
  if (Array.isArray(body.sections)) body.sections.slice(0, 12).forEach(item => {
    if (!item || typeof item !== 'object') return;
    const section = item as Record<string, unknown>;
    const text = cleanString(section.text, 4000);
    const citations = Array.isArray(section.citations) ? [...new Set(section.citations.filter((id): id is number => typeof id === 'number' && validCitations.has(id)))] : [];
    if (text && citations.length) sections.push({ text, citations });
  });
  const mode = body.mode === 'generated' ? 'generated' : 'source-excerpts';
  const answer = cleanString(body.answer, 12000);
  if (!sections.length && answer) {
    // Generated answers without a valid citation are never presented as grounded answers.
    answer.split(/\n\s*\n/).slice(0, 12).forEach(text => {
      const citations = [...text.matchAll(/\[(\d+)\]/g)].map(match => Number(match[1])).filter(id => validCitations.has(id));
      if (citations.length) sections.push({ text, citations: [...new Set(citations)] });
    });
  }
  if (!sections.length && mode === 'source-excerpts') sources.filter(source => source.passage).forEach(source => {
    sections.push({ text: source.passage, citations: [source.id] });
  });
  if (!sections.length) return null;
  return { available: true, mode, answer, sources, sections, followUps: stringQueries(body.followUps, 4), notice: cleanString(body.notice, 300) };
}

/** Loads independently, so an unavailable Nova provider never blocks ordinary results. */
export function SearchOverview({ query, country = 'ALL', safe = 'moderate', source = 'auto', language, mode = 'overview', enabled = true,
  newTab = true, onSearch, onSpeak, showUnavailable = true }: {
  query: string; country?: string; safe?: Safety; source?: SearchScope; language?: string; mode?: OverviewMode; enabled?: boolean;
  newTab?: boolean; onSearch?: (query: string) => void; onSpeak?: (text: string) => void; showUnavailable?: boolean;
}) {
const __bzEffectGuard0=useSyncGuard();

  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const baseId = useId();
  const detailId = `${baseId}-overview`;
  const sourceId = `${baseId}-sources`;
  useSyncEffect(() => {
const __bzEffectCurrent0=__bzEffectGuard0();

    ((value:Parameters<typeof setData>[0])=>__bzEffectCurrent0()?setData(value):undefined)(null); ((value:Parameters<typeof setFailed>[0])=>__bzEffectCurrent0()?setFailed(value):undefined)(false); ((value:Parameters<typeof setExpanded>[0])=>__bzEffectCurrent0()?setExpanded(value):undefined)(false); ((value:Parameters<typeof setSourcesOpen>[0])=>__bzEffectCurrent0()?setSourcesOpen(value):undefined)(false);
    if (!enabled || !query.trim()) { ((value:Parameters<typeof setLoading>[0])=>__bzEffectCurrent0()?setLoading(value):undefined)(false); return; }
    const controller = new AbortController();
    ((value:Parameters<typeof setLoading>[0])=>__bzEffectCurrent0()?setLoading(value):undefined)(true);
    const params = new URLSearchParams({ q: query.trim().slice(0, 200), country, safe, mode, source });
    if (language && language !== 'auto') params.set('language', language);
    void (async () => {
      try {
        const response = await fetch(`/api/overview?${params}`, { signal: controller.signal, credentials: 'same-origin', cache: 'no-store' });
        const body: unknown = await response.json();
        if (controller.signal.aborted) return;
        const overview = response.ok ? readOverview(body) : null;
        ((value:Parameters<typeof setData>[0])=>__bzEffectCurrent0()?setData(value):undefined)(overview); ((value:Parameters<typeof setFailed>[0])=>__bzEffectCurrent0()?setFailed(value):undefined)(!overview);
      } catch {
        if (!controller.signal.aborted) ((value:Parameters<typeof setFailed>[0])=>__bzEffectCurrent0()?setFailed(value):undefined)(true);
      } finally { if (!controller.signal.aborted) ((value:Parameters<typeof setLoading>[0])=>__bzEffectCurrent0()?setLoading(value):undefined)(false); }
    })();
    return () => controller.abort();
  }, [query, country, safe, source, language, mode, enabled, attempt],["account","platform"],{...({}),onAccessLost:()=>{__bzEffectGuard0();setData(null);setLoading(false);setFailed(false);setExpanded(false);setSourcesOpen(false);setAttempt(0);}});
  if (!enabled || !query.trim()) return null;
  if (loading) return <section className="bz15-overview bz15-overview-loading" aria-label="Loading Nova overview" aria-busy="true">
    <div className="bz15-module-heading"><Spark/><span>Finding sources</span></div>
    <div className="bz15-skeleton-lines" aria-hidden="true"><span/><span/><span/></div>
    <span className="bz15-visually-hidden" role="status">Nova is checking sources. Your search results are available separately.</span>
  </section>;
  if (!data) return failed && showUnavailable ? <SearchCapabilities label={mode === 'deep' || mode === 'research' ? 'Research mode is not connected yet' : 'Nova overview is unavailable'}
    message="You can still explore the search results below." onRetry={() => setAttempt(value => value + 1)}/> : null;
  const target = newTab ? '_blank' : '_self';
  const visibleSections = expanded ? data.sections : data.sections.slice(0, mode === 'quick' ? 1 : 2);
  const citedText = data.sections.map(section => section.text.replace(/\[\d+\]/g, '')).join('\n\n');
  function citation(id: number): ReactNode {
    const source = data?.sources.find(item => item.id === id);
    return source ? <a className="bz15-citation" href={source.url} target={target} rel="noopener noreferrer" referrerPolicy="no-referrer" aria-label={`Source ${id}: ${source.title}`}>{id}</a> : null;
  }
  return <article className="bz15-overview" aria-label={data.mode === 'generated' ? 'Nova overview with cited sources' : 'Source excerpts'}>
    <header className="bz15-module-heading"><Spark/><h2>{data.mode === 'generated' ? 'Nova Overview' : 'Source excerpts'}</h2>
      {onSpeak && <button className="bz15-icon-button" type="button" aria-label={data.mode === 'generated' ? 'Read Nova overview aloud' : 'Read source excerpts aloud'} onClick={() => onSpeak(citedText)}><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m11 4-5 4H3v8h3l5 4V4Z"/><path d="M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/></svg></button>}
    </header>
    <div className="bz15-overview-body" id={detailId}>{visibleSections.map((section, index) => <p key={index}>
      {section.text.replace(/\[\d+\]/g, '').trim()}
      <span className="bz15-citations">{section.citations.map(id => <Fragment key={id}>{citation(id)}</Fragment>)}</span>
    </p>)}</div>
    <div className="bz15-overview-actions">
      <button type="button" className="bz15-source-toggle" aria-expanded={sourcesOpen} aria-controls={sourceId} onClick={() => setSourcesOpen(value => !value)}><span className="bz15-source-dots" aria-hidden="true">{data.sources.slice(0, 3).map(source => <span key={source.id}>{source.publisher.charAt(0).toUpperCase()}</span>)}</span>Sources <span className="bz15-count">{data.sources.length}</span><Chevron open={sourcesOpen}/></button>
      {data.sections.length > visibleSections.length || expanded ? <button className="bz15-expand" type="button" aria-expanded={expanded} aria-controls={detailId} onClick={() => setExpanded(value => !value)}>{expanded ? 'Show less' : 'Show more'}<Chevron open={expanded}/></button> : null}
    </div>
    <div className="bz15-source-list" id={sourceId} hidden={!sourcesOpen}>{data.sources.map(source => <a key={source.id} href={source.url} target={target} rel="noopener noreferrer" referrerPolicy="no-referrer">
      <span className="bz15-source-number">{source.id}</span><span><small>{source.publisher}</small><strong>{source.title}</strong>{source.passage && <span className="bz15-source-passage">{source.passage}</span>}</span>
    </a>)}</div>
    <small className="bz15-evidence-note">{data.mode === 'source-excerpts' ? 'Excerpts from published sources. Open each source for the full context.' : 'Nova used these search sources. Check the originals for important decisions.'}</small>
    {data.followUps.length > 0 && onSearch && <SearchRelatedQueries queries={data.followUps} onSearch={onSearch} label="Explore further" compact/>}
  </article>;
}

/** Only accepts deterministic data returned by the search engine. */
export function SearchQuickAnswer({ answer }: { answer?: SearchQuickAnswerData | null }) {
  const [copyStatus, setCopyStatus] = useState('');
  useEffect(() => setCopyStatus(''), [answer?.value]);
  if (!answer || !['calculator', 'unit', 'time'].includes(answer.type) || !answer.value || !['bazaara_calculation', 'iana_time_zone'].includes(answer.source)) return null;
  async function copy() {
    try { await navigator.clipboard.writeText(answer!.value); setCopyStatus('Copied'); }
    catch { setCopyStatus('Select the answer to copy it.'); }
  }
  return <section className="bz15-quick-answer" aria-label={answer.title}>
    <div className="bz15-answer-heading"><h2>{answer.title}</h2><button type="button" className="bz15-icon-button" onClick={copy} aria-label="Copy answer"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></svg></button></div>
    <output className="bz15-answer-value">{answer.value}</output>
    {answer.detail && <p>{answer.detail}</p>}
    <small>{answer.source === 'iana_time_zone' ? 'IANA time zone data · at search time' : 'Calculated by Bazaara'}</small>
    <span className="bz15-copy-status" role="status">{copyStatus}</span>
  </section>;
}

/** A staged form: changing a control does not send a search until Apply is selected. */
export function SearchRefinements({ value, onChange, category = 'web' }: {
  value: SearchRefinementValues; onChange: (next: SearchRefinementValues) => void; category?: string;
}) {
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState('');
  const baseId = useId();
  useEffect(() => { setDraft(value); setError(''); }, [value]);
  function field<K extends keyof SearchRefinementValues>(key: K, next: SearchRefinementValues[K]) {
    setDraft(previous => ({ ...previous, [key]: next })); setError('');
  }
  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (draft.after && draft.before && draft.after > draft.before) { setError('The start date must come before the end date.'); return; }
    const site = draft.site.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '');
    if (site && (!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(site) || site.length > 253)) {
      setError('Enter a website domain, for example example.com.'); return;
    }
    onChange({ ...draft, site });
  }
  const hasValues = Object.entries(value).some(([key, item]) => item !== SEARCH_REFINEMENT_DEFAULTS[key as keyof SearchRefinementValues]);
  return <form className="bz15-refinements" onSubmit={apply} aria-label="Refine search results">
    <div className="bz15-filter-fields">
      <label htmlFor={`${baseId}-sort`}>Sort by<select id={`${baseId}-sort`} value={draft.sort} onChange={event => field('sort', event.target.value as SearchRefinementValues['sort'])}><option value="relevance">Relevance</option><option value="date">Newest</option></select></label>
      <label htmlFor={`${baseId}-site`}>Website<input id={`${baseId}-site`} value={draft.site} maxLength={253} onChange={event => field('site', event.target.value)} placeholder="example.com" autoCapitalize="none" autoCorrect="off" spellCheck={false}/></label>
      <label htmlFor={`${baseId}-filetype`}>File type<select id={`${baseId}-filetype`} value={draft.filetype} onChange={event => field('filetype', event.target.value)}><option value="">Any type</option><option value="pdf">PDF</option><option value="doc">Word (DOC)</option><option value="docx">Word (DOCX)</option><option value="ppt">Presentation (PPT)</option><option value="pptx">Presentation (PPTX)</option><option value="xls">Spreadsheet (XLS)</option><option value="xlsx">Spreadsheet (XLSX)</option><option value="txt">Text</option></select></label>
      <label htmlFor={`${baseId}-after`}>From date<input id={`${baseId}-after`} type="date" value={draft.after} onChange={event => field('after', event.target.value)}/></label>
      <label htmlFor={`${baseId}-before`}>Until date<input id={`${baseId}-before`} type="date" value={draft.before} min={draft.after || undefined} onChange={event => field('before', event.target.value)}/></label>
      <label htmlFor={`${baseId}-language`}>Language<select id={`${baseId}-language`} value={draft.language} onChange={event => field('language', event.target.value)}><option value="">Any language</option><option value="en">English</option><option value="ha">Hausa</option><option value="ig">Igbo</option><option value="yo">Yorùbá</option><option value="fr">Français</option><option value="ar">العربية</option><option value="sw">Kiswahili</option><option value="es">Español</option><option value="de">Deutsch</option><option value="pt">Português</option><option value="hi">हिन्दी</option><option value="zh">中文</option><option value="ja">日本語</option></select></label>
      {category === 'images' && <>
        <label htmlFor={`${baseId}-size`}>Image size<select id={`${baseId}-size`} value={draft.imageSize} onChange={event => field('imageSize', event.target.value)}><option value="">Any size</option><option value="small">Small</option><option value="medium">Medium</option><option value="large">Large</option></select></label>
        <label htmlFor={`${baseId}-orientation`}>Orientation<select id={`${baseId}-orientation`} value={draft.imageOrientation} onChange={event => field('imageOrientation', event.target.value)}><option value="">Any orientation</option><option value="landscape">Landscape</option><option value="portrait">Portrait</option><option value="square">Square</option></select></label>
        <label htmlFor={`${baseId}-image-type`}>Image format<select id={`${baseId}-image-type`} value={draft.imageType} onChange={event => field('imageType', event.target.value)}><option value="">Any format</option><option value="jpg">JPEG</option><option value="png">PNG</option><option value="webp">WebP</option><option value="gif">GIF</option></select></label>
      </>}
    </div>
    {error && <p className="bz15-filter-error" role="alert">{error}</p>}
    <div className="bz15-filter-actions"><button type="submit">Apply filters</button>{hasValues && <button type="button" onClick={() => { setDraft(SEARCH_REFINEMENT_DEFAULTS); setError(''); onChange({ ...SEARCH_REFINEMENT_DEFAULTS }); }}>Clear filters</button>}<small>Filters use metadata available in the index.</small></div>
  </form>;
}

export function SearchRelatedQueries({ queries, onSearch, label = 'Related searches', compact = false }: {
  queries: string[]; onSearch: (query: string) => void; label?: string; compact?: boolean;
}) {
  const items = stringQueries(queries);
  if (!items.length) return null;
  return <section className={`bz15-related${compact ? ' bz15-related-compact' : ''}`} aria-label={label}>
    <h2>{label}</h2><div>{items.map(query => <button key={query} type="button" onClick={() => onSearch(query)}><SearchIcon/><span>{query}</span></button>)}</div>
  </section>;
}

export function SearchCapabilities({ label, message, onRetry }: { label: string; message?: string; onRetry?: () => void }) {
  return <div className="bz15-capability" role="status"><div><strong>{label}</strong>{message && <p>{message}</p>}</div>{onRetry && <button type="button" onClick={onRetry}>Try again</button>}</div>;
}

/** History is supplied by the caller only after that user's opt-in. */
export function useSearchSuggestions({ query, country = 'ALL', source = 'auto', enabled = true, history = [] }: {
  query: string; country?: string; source?: SearchScope; enabled?: boolean; history?: ReadonlyArray<{ q: string; at?: number }>;
}) {
const __bzEffectGuard1=useSyncGuard();

  const [remote, setRemote] = useState<{ query: string; country: string; source: SearchScope; items: SearchSuggestion[] }>({ query: '', country: '', source: 'auto', items: [] });
  const [loading, setLoading] = useState(false);
  const normalized = query.trim().normalize('NFKC').replace(/\s+/g, ' ').slice(0, 200);
  useSyncEffect(() => {
const __bzEffectCurrent1=__bzEffectGuard1();

    if (!enabled || normalized.length < 2) { ((value:Parameters<typeof setLoading>[0])=>__bzEffectCurrent1()?setLoading(value):undefined)(false); return; }
    const controller = new AbortController();
    const debounce = window.setTimeout(() => {
      ((value:Parameters<typeof setLoading>[0])=>__bzEffectCurrent1()?setLoading(value):undefined)(true);
      const params = new URLSearchParams({ q: normalized, country, source, limit: '6' });
      void (async () => {
        try {
          const response = await fetch(`/api/suggest?${params}`, { signal: controller.signal, credentials: 'same-origin', cache: 'no-store' });
          const raw: unknown = await response.json();
          if (controller.signal.aborted) return;
          const body = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
          const items: SearchSuggestion[] = [];
          if (response.ok && Array.isArray(body.suggestions)) body.suggestions.slice(0, 8).forEach(item => {
            if (!item || typeof item !== 'object') return;
            const suggestion = item as Record<string, unknown>;
            const q = cleanString(suggestion.query, 200);
            if (!q) return;
            const source = ['index', 'trending', 'entity', 'ecosystem'].includes(String(suggestion.source)) ? suggestion.source as SearchSuggestion['source'] : 'index';
            items.push({ query: q, label: cleanString(suggestion.label, 200) || q, source });
          });
          ((value:Parameters<typeof setRemote>[0])=>__bzEffectCurrent1()?setRemote(value):undefined)({ query: normalized, country, source, items });
        } catch { if (!controller.signal.aborted) ((value:Parameters<typeof setRemote>[0])=>__bzEffectCurrent1()?setRemote(value):undefined)({ query: normalized, country, source, items: [] }); }
        finally { if (!controller.signal.aborted) ((value:Parameters<typeof setLoading>[0])=>__bzEffectCurrent1()?setLoading(value):undefined)(false); }
      })();
    }, 180);
    return () => { window.clearTimeout(debounce); controller.abort(); };
  }, [normalized, country, source, enabled],["account","platform"],{...({}),onAccessLost:()=>{__bzEffectGuard1();setLoading(false);}});
  const suggestions = useMemo(() => {
    if (!enabled || !normalized) return [];
    const prefix = normalized.toLocaleLowerCase();
    const personal: SearchSuggestion[] = history.filter(item => typeof item.q === 'string' && item.q.toLocaleLowerCase().startsWith(prefix))
      .slice().sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 4).map(item => ({ query: item.q.slice(0, 200), label: item.q.slice(0, 200), source: 'history' }));
    const merged = [...personal, ...(remote.query === normalized && remote.country === country && remote.source === source ? remote.items : [])];
    const seen = new Set<string>();
    return merged.filter(item => { const key = item.query.toLocaleLowerCase(); if (seen.has(key)) return false; seen.add(key); return true; }).slice(0, 8);
  }, [enabled, normalized, history, remote, country, source]);
  return { suggestions, loading };
}

/** Parent input owns keyboard handling, aria-controls and aria-activedescendant. */
export function SearchSuggestionList({ id, items, activeIndex, onSelect, onActiveIndexChange }: {
  id: string; items: SearchSuggestion[]; activeIndex: number; onSelect: (query: string) => void; onActiveIndexChange?: (index: number) => void;
}) {
  if (!items.length) return null;
  return <div id={id} className="bz15-suggestions" role="listbox" aria-label="Search suggestions">{items.map((item, index) => <div
    key={`${item.source}-${item.query}`} id={`${id}-${index}`} role="option" aria-selected={index === activeIndex}
    className="bz15-suggestion" onMouseDown={event => event.preventDefault()} onMouseEnter={() => onActiveIndexChange?.(index)} onClick={() => onSelect(item.query)}>
    {item.source === 'history' ? <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/></svg> : <SearchIcon/>}
    <span>{item.label}</span><small>{item.source === 'history' ? 'Your history' : item.source === 'ecosystem' ? 'Bazaara' : item.source === 'trending' ? 'Trending' : item.source === 'entity' ? 'Suggested' : 'From the index'}</small>
  </div>)}</div>;
}

/* BAZAARA_PLATFORM_SYNC_ACCESS_V1 */
