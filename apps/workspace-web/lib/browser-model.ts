export type BrowserTab = { id: string; label: string; url: string; pinned: boolean };
export type BrowserEntry = { id: string; label: string; url: string; at: number };

export const SEARCH_ORIGIN = 'http://localhost:3020/';
export type SearchProvider = 'bazaara' | 'google' | 'yahoo';
export const SEARCH_PROVIDERS: Record<SearchProvider, { label: string; origin: string; queryKey: string }> = {
  bazaara: { label: 'Bazaara', origin: SEARCH_ORIGIN, queryKey: 'q' },
  google: { label: 'Google', origin: 'https://www.google.com/search', queryKey: 'q' },
  yahoo: { label: 'Yahoo', origin: 'https://search.yahoo.com/search', queryKey: 'p' },
};

export function resolveAddress(raw: string, provider: SearchProvider = 'bazaara'): string | null {
  const input = raw.trim();
  if (!input) return null;
  if (/^(?:javascript|data|file|blob|vbscript|about):/i.test(input)) return null;
  if (input.startsWith('http://') || input.startsWith('https://')) {
    try { const url = new URL(input); return ['http:', 'https:'].includes(url.protocol) ? url.href : null; } catch { return null; }
  }
  if (/^(?:localhost|127\.0\.0\.1)(?::\d+)?(?:\/[^\s]*)?$/i.test(input)) return `http://${input}`;
  if (/^[^\s/?#]+\.[a-z]{2,}(?::\d+)?(?:[/?#][^\s]*)?$/i.test(input)) {
    try { return new URL(`https://${input}`).href; } catch { return null; }
  }
  const search = SEARCH_PROVIDERS[provider];
  return `${search.origin}?${search.queryKey}=${encodeURIComponent(input)}`;
}

export function pageLabel(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.origin === SEARCH_ORIGIN.slice(0, -1) && parsed.searchParams.has('q')) return `Bazaara: ${parsed.searchParams.get('q')}`;
    if (parsed.hostname === 'www.google.com' && parsed.pathname === '/search') return `Google: ${parsed.searchParams.get('q') || 'Search'}`;
    if (parsed.hostname === 'search.yahoo.com' && parsed.pathname === '/search') return `Yahoo: ${parsed.searchParams.get('p') || 'Search'}`;
    return parsed.hostname.replace(/^www\./, '') || 'New tab';
  } catch { return 'New tab'; }
}

export function safeEntries(value: unknown): BrowserEntry[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is BrowserEntry => !!item && typeof item === 'object' && typeof item.id === 'string' && typeof item.label === 'string' && typeof item.url === 'string' && typeof item.at === 'number' && /^(https?:)\/\//i.test(item.url)).slice(0, 100);
}

export function safeTabs(value: unknown): BrowserTab[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is BrowserTab => !!item && typeof item === 'object' && typeof item.id === 'string' && typeof item.label === 'string' && typeof item.url === 'string' && typeof item.pinned === 'boolean' && (!item.url || /^(https?:)\/\//i.test(item.url))).slice(0, 20);
}
