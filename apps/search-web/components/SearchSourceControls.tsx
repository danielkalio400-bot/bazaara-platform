'use client';

import { useEffect, useState } from 'react';
import '../app/search-sources-v16.css';
/* BAZAARA_PLATFORM_SYNC_EFFECTS_V1 */
import {useSyncEffect,useSyncGuard} from "../../../packages/platform-sync/src/react";


export type SearchScope = 'auto' | 'owned' | 'external' | 'ecosystem' | 'personal';
const SCOPES: { id: SearchScope; label: string }[] = [
  { id: 'auto', label: 'Available sources' },
  { id: 'owned', label: 'Bazaara index' },
  { id: 'ecosystem', label: 'Public Bazaara' },
  { id: 'external', label: 'Connected web provider' },
  { id: 'personal', label: 'Your private content' },
];
export function validSearchScope(value: unknown): SearchScope {
  return SCOPES.some(item => item.id === value) ? value as SearchScope : 'auto';
}
function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function coverageCount(value: unknown): number | null {
  return Number.isSafeInteger(value) && (value as number) >= 0 ? value as number : null;
}

export default function SearchSourceControls({ value, onChange, personalSignInUrl }: {
  value: SearchScope; onChange: (value: SearchScope) => void; personalSignInUrl?: string;
}) {
const __bzEffectGuard1=useSyncGuard();

const __bzEffectGuard0=useSyncGuard();

  const [status, setStatus] = useState<Record<string, unknown> | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [sharedStatus, setSharedStatus] = useState<Record<string, unknown> | null>(null);
  useSyncEffect(() => {
const __bzEffectCurrent0=__bzEffectGuard0();

    const controller = new AbortController();
    ((value:Parameters<typeof setFailed>[0])=>__bzEffectCurrent0()?setFailed(value):undefined)(false); ((value:Parameters<typeof setStatus>[0])=>__bzEffectCurrent0()?setStatus(value):undefined)(null);
    void fetch('/api/search-status', { signal: controller.signal, credentials: 'same-origin', cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error('Search status unavailable');
        const body: unknown = await response.json();
        if (!controller.signal.aborted) ((value:Parameters<typeof setStatus>[0])=>__bzEffectCurrent0()?setStatus(value):undefined)(record(body));
      }).catch(() => { if (!controller.signal.aborted) ((value:Parameters<typeof setFailed>[0])=>__bzEffectCurrent0()?setFailed(value):undefined)(true); });
    return () => controller.abort();
  }, [attempt],["account","platform"],{...({}),onAccessLost:()=>{__bzEffectGuard1();__bzEffectGuard0();setStatus(null);setFailed(false);setAttempt(0);setSharedStatus(null);}});
  useSyncEffect(() => {
const __bzEffectCurrent1=__bzEffectGuard1();

    const controller = new AbortController(); ((value:Parameters<typeof setSharedStatus>[0])=>__bzEffectCurrent1()?setSharedStatus(value):undefined)(null);
    void fetch('/api/platform-capabilities', { signal: controller.signal, credentials: 'same-origin', cache: 'no-store' })
      .then(async response => response.ok ? await response.json() as unknown : null)
      .then(body => { if (!controller.signal.aborted) ((value:Parameters<typeof setSharedStatus>[0])=>__bzEffectCurrent1()?setSharedStatus(value):undefined)(record(body)); })
      .catch(() => { if (!controller.signal.aborted) ((value:Parameters<typeof setSharedStatus>[0])=>__bzEffectCurrent1()?setSharedStatus(value):undefined)({ ready: false }); });
    return () => controller.abort();
  }, [attempt],["account","platform"],{...({}),onAccessLost:()=>{__bzEffectGuard1();__bzEffectGuard0();setStatus(null);setFailed(false);setAttempt(0);setSharedStatus(null);}});
  const sources = record(status?.sources);
  const owned = record(status?.owned ?? sources.owned);
  const coverage = record(owned.coverage);
  const publicDocuments = coverageCount(coverage.publicDocuments);
  const external = record(status?.external ?? sources.external);
  const ecosystem = record(status?.ecosystem ?? sources.ecosystem);
  const personal = record(status?.personal ?? sources.personal);
  const sourceList: Record<string, unknown>[] = Array.isArray(ecosystem.sources) ? ecosystem.sources.slice(0, 8).map(record)
    : Object.entries(record(ecosystem.sources)).slice(0, 8).map(([id, value]) => ({ ...record(value), id }));
  const labels = sourceList.map(source => ({
    label: typeof source.label === 'string' ? source.label.slice(0, 100) : typeof source.id === 'string' ? source.id.slice(0, 100) : 'Bazaara source',
    available: source.available === true,
    configured: source.configured === true,
  }));
  const sharedCapabilities = Array.isArray(sharedStatus?.capabilities) ? sharedStatus.capabilities.map(record) : [];
  const novaStatus = sharedCapabilities.find(item => item.id === 'nova.generate')?.status;
  return <div className="bz16-search-sources">
    <label><span>Search in</span><select aria-label="Search source" value={value} onChange={event => onChange(validSearchScope(event.target.value))}>
      {SCOPES.map(scope => <option key={scope.id} value={scope.id}>{scope.label}</option>)}
    </select></label>
    <details className="bz16-source-details"><summary>Source coverage</summary>
      <div className="bz16-source-panel">
        <h3>Connected search sources</h3>
        {failed ? <p role="status">Source status is unavailable. <button type="button" onClick={() => setAttempt(value => value + 1)}>Check again</button></p> : !status ? <p role="status">Checking available sources…</p> : <ul>
          <li><strong>Bazaara index</strong><span>{owned.available === true ? publicDocuments === null ? 'Ready · indexed sources only' : `Ready · ${publicDocuments.toLocaleString()} public documents` : 'Not available'}</span></li>
          <li><strong>Connected web provider</strong><span>{external.enabled === true && external.configured === true ? 'Configured · enabled' : external.configured === true ? 'Configured · not enabled' : 'Not connected'}</span></li>
          {labels.map((source, index) => <li key={`${source.label}-${index}`}><strong>{source.label}</strong><span>{source.available ? 'Connected' : source.configured ? 'Configured · connection not verified' : 'Not connected'}</span></li>)}
          <li><strong>Nova generation</strong><span>{novaStatus === 'available' ? 'Configured' : novaStatus === 'limited' ? 'Limited availability' : sharedStatus === null ? 'Checking connection…' : 'Not connected'}</span></li>
          <li><strong>Your private content</strong><span>{personal.configured === true ? 'Configured · BazID sign-in checked on each search' : 'Private owned index not configured'}</span></li>
        </ul>}
        <p>Search can find content in its connected sources. A larger permitted index or a connected web provider is needed for broader web coverage.</p>
      </div>
    </details>
    {value === 'personal' && <p className="bz16-personal-note">Search your permitted private index with BazID. Private queries stay out of links, suggestions, and browser-saved search history. Region filtering and private image search are unavailable. {personalSignInUrl && <a href={personalSignInUrl}>Open BazID</a>}</p>}
  </div>;
}

/* BAZAARA_PLATFORM_SYNC_ACCESS_V1 */
