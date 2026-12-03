'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import SearchAppIcon from './SearchAppIcon';
import '../app/search-launcher-v11.css';

type CatalogApp = { id: string; name: string; port: number };

const CATALOG: CatalogApp[] = [
  { id: 'bazid', name: 'BazID', port: 3004 },
  { id: 'search', name: 'BSearch', port: 3020 },
  { id: 'bmap', name: 'BMap', port: 3038 },
  { id: 'bmail', name: 'BMail', port: 3036 },
  { id: 'bazmeet', name: 'BMeet', port: 3037 },
  { id: 'bchat', name: 'BChat', port: 3060 },
  { id: 'bicord', name: 'Bicord', port: 3058 },
  { id: 'zimzam', name: 'ZimZam', port: 3059 },
  { id: 'news', name: 'BNews', port: 3040 },
  { id: 'contacts', name: 'BContacts', port: 3029 },
  { id: 'box', name: 'Box', port: 3022 },
  { id: 'calendar', name: 'BCalendar', port: 3028 },
  { id: 'docs', name: 'Docs', port: 3023 },
  { id: 'sheets', name: 'Sheets', port: 3024 },
  { id: 'bazlens', name: 'BazLenz', port: 3041 },
  { id: 'translate', name: 'BTranslate', port: 3039 },
  { id: 'slides', name: 'Slides', port: 3025 },
  { id: 'forms', name: 'Forms', port: 3026 },
  { id: 'notes', name: 'Notes', port: 3027 },
  { id: 'tasks', name: 'Tasks', port: 3045 },
  { id: 'projects', name: 'Projects', port: 3034 },
  { id: 'flow', name: 'Flow', port: 3035 },
  { id: 'photos', name: 'Photos', port: 3030 },
  { id: 'vault', name: 'Vault', port: 3031 },
  { id: 'bcloud', name: 'BCloud', port: 3043 },
  { id: 'bazshield', name: 'BazShield', port: 3054 },
  { id: 'sites', name: 'Sites', port: 3042 },
  { id: 'boards', name: 'Boards', port: 3033 },
  { id: 'spaces', name: 'Spaces', port: 3032 },
  { id: 'learn', name: 'Learn', port: 3048 },
  { id: 'home', name: 'Bazaara Home', port: 3005 },
  { id: 'workspace', name: 'Workspace', port: 3021 },
  { id: 'one', name: 'Bazaara One', port: 3051 },
  { id: 'analytics', name: 'Analytics', port: 3052 },
  { id: 'admin', name: 'Admin', port: 3044 },
  { id: 'groups', name: 'Groups', port: 3046 },
];

const STORAGE_KEY = 'bazaara-search-launcher-favorites-v85';
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

function getAppHref(app: CatalogApp): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const config: unknown = JSON.parse(process.env.NEXT_PUBLIC_BAZAARA_APP_URLS || '{}');
    const configured = config && typeof config === 'object' && !Array.isArray(config)
      ? (config as Record<string, unknown>)[app.id]
      : null;
    if (typeof configured === 'string') {
      const url = new URL(configured);
      const isLocalHttp = url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname);
      if ((url.protocol === 'https:' || isLocalHttp) && !url.username && !url.password) return url.href;
    }
  } catch { /* Invalid configuration must never produce an unsafe launch URL. */ }

  if (!LOCAL_HOSTS.has(window.location.hostname)) return null;
  const url = new URL(window.location.origin);
  url.port = String(app.port);
  url.pathname = '/';
  return url.href;
}

export default function SearchAppLauncher({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [savedOrder, setSavedOrder] = useState<string[]>([]);
  const root = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (Array.isArray(saved)) {
        setSavedOrder(Array.from(new Set(saved.filter((id): id is string =>
          typeof id === 'string' && CATALOG.some(app => app.id === id)))).slice(0, 15));
      }
    } catch { /* The complete catalog also works without browser storage. */ }
  }, []);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusable = () => Array.from(root.current?.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), [tabindex="0"]') || []);
    const timer = window.setTimeout(() => (focusable()[0] || root.current)?.focus(), 0);
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const elements = focusable();
      const first = elements[0];
      const last = elements[elements.length - 1];
      if (!first || !last) {
        event.preventDefault();
        root.current?.focus();
        return;
      }
      const outside = !root.current?.contains(document.activeElement);
      if (event.shiftKey && (document.activeElement === first || outside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || outside)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKey, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', handleKey, true);
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [open]);

  const apps = useMemo(() => {
    const preferred = savedOrder.map(id => CATALOG.find(app => app.id === id))
      .filter((app): app is CatalogApp => !!app);
    return [...preferred, ...CATALOG.filter(app => !savedOrder.includes(app.id))];
  }, [savedOrder]);

  if (!open) return null;
  const account = CATALOG.find(app => app.id === 'bazid');
  const accountHref = account ? getAppHref(account) : null;

  const tile = (app: CatalogApp) => {
    const href = getAppHref(app);
    const content = <><SearchAppIcon name={app.id} /><span className="bz11-app-name">{app.name}</span></>;
    return href ? <a key={app.id} className="bz11-app-tile" href={href} onClick={onClose}
      aria-label={`Open ${app.name}`}>{content}</a>
      : <div key={app.id} className="bz11-app-tile bz11-app-unavailable" aria-disabled="true"
        title={`${app.name} is not connected yet`}>{content}<span className="bz11-app-status">Not connected</span></div>;
  };

  return <div className="bz11-launcher-backdrop" onPointerDown={event => {
    if (event.target === event.currentTarget) onClose();
  }}>
    <div className="bz11-launcher" ref={root} role="dialog" aria-modal="true"
      aria-label="BAZAARA app launcher" tabIndex={-1}>
      <div className="bz11-launcher-account">
        {accountHref ? <a href={accountHref} onClick={onClose}>Sign in with BazID</a>
          : <span>Your Bazaara apps</span>}
        <button className="bz11-launcher-close" type="button" onClick={onClose} aria-label="Close app launcher">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <div className="bz11-launcher-scroll">
        <div className="bz11-app-grid" role="group" aria-label="Your Bazaara apps">{apps.slice(0, 12).map(tile)}</div>
        <div className="bz11-app-grid bz11-app-grid-more" role="group" aria-label="More Bazaara apps">{apps.slice(12).map(tile)}</div>
        <a className="bz11-more-apps" href="/connected" onClick={onClose}>Explore all Bazaara apps
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M5 12h14m-6-6 6 6-6 6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </a>
      </div>
    </div>
  </div>;
}
