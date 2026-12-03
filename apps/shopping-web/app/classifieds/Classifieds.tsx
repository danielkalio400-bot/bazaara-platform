'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import styles from '../marketplace/marketplace.module.css';

type Country = 'NG' | 'GH';
const markets = { NG: { name: 'Nigeria', currency: 'NGN' }, GH: { name: 'Ghana', currency: 'GHS' } } as const;
type Listing = {
  id: string;
  country: Country;
  title: string;
  description: string;
  priceMinor: number;
  contactEmail: string;
  archivedAt: string | null;
};
type Listings = { listings: Listing[]; hasNext?: boolean };
const api = '/api/classifieds';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(api + path, { ...init, cache: 'no-store' });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error?.message || 'Classified listings are unavailable.');
  return body;
}

function ListingCards({ listings, archive, busy }: { listings: Listing[]; archive?: (id: string) => void; busy?: boolean }) {
  if (!listings.length) return <p>No listings found.</p>;
  return <ul className={styles.listingGrid}>{listings.map(listing => <li key={listing.id} className={styles.listing}>
    <h3>{listing.title}</h3>
    <strong>{new Intl.NumberFormat('en', { style: 'currency', currency: markets[listing.country].currency }).format(listing.priceMinor / 100)}</strong>
    <p>{markets[listing.country].name}{listing.archivedAt ? ' · Archived' : ''}</p>
    <p>{listing.description}</p>
    {archive
      ? !listing.archivedAt && <button type="button" onClick={() => archive(listing.id)} disabled={busy}>Archive listing</button>
      : <a href={`mailto:${encodeURIComponent(listing.contactEmail)}`}>Email seller</a>}
  </li>)}</ul>;
}

export default function Classifieds() {
  const [country, setCountry] = useState<Country>('NG');
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [showMine, setShowMine] = useState(false);
  return <>
    <div className={styles.toolbar}>
      <label>Market <select value={country} onChange={event => {
        setCountry(event.target.value === 'GH' ? 'GH' : 'NG');
        setPage(1);
      }}><option value="NG">Nigeria</option><option value="GH">Ghana</option></select></label>
    </div>
    <PublicListings key={`${country}:${page}:${revision}`} country={country} page={page} setPage={setPage} />
    <details className={styles.extensions} onToggle={event => setShowMine(event.currentTarget.open)}>
      <summary>Sell an item or manage my listings</summary>
      {showMine && <SellerListings country={country} onChanged={() => setRevision(current => current + 1)} />}
    </details>
    <p><Link href="/support">Report a problem with a listing</Link></p>
  </>;
}

function PublicListings({ country, page, setPage }: { country: Country; page: number; setPage: (page: number) => void }) {
  const [data, setData] = useState<Listings | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    void request<Listings>(`?country=${country}&page=${page}`, { signal: controller.signal })
      .then(setData).catch(error => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, [country, page]);
  return <section aria-label={markets[country].name + ' listings'}>
    {error && <p role="alert">{error}</p>}
    {!data && !error && <p role="status">Loading listings…</p>}
    {data && <ListingCards listings={data.listings} />}
    <nav className={styles.toolbar} aria-label="Listing pages">
      {page > 1 && <button type="button" onClick={() => setPage(page - 1)}>Previous page</button>}
      {data?.hasNext && <button type="button" onClick={() => setPage(page + 1)}>Next page</button>}
    </nav>
  </section>;
}

function SellerListings({ country, onChanged }: { country: Country; onChanged: () => void }) {
  const [market, setMarket] = useState(country);
  const [data, setData] = useState<Listings | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    void request<Listings>('/mine', { signal: controller.signal })
      .then(setData).catch(error => { if (!controller.signal.aborted) setError(error.message); });
    return () => controller.abort();
  }, []);

  async function update(path: string, init: RequestInit, success: string, reset?: () => void) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await request(path, init);
      reset?.();
      setNotice(success);
      onChanged();
      setData(await request<Listings>('/mine'));
    } catch (error) {
      setError(error instanceof Error ? error.message : 'The listing could not be updated.');
    } finally {
      setBusy(false);
    }
  }

  function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    void update('', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
      country: market, title: values.get('title'), description: values.get('description'),
      priceMinor: Math.round(Number(values.get('price')) * 100), contactEmail: values.get('email'),
      publishContact: values.get('consent') === 'on',
    }) }, 'Listing published.', () => form.reset());
  }

  return <>
    {error && <p role="alert">{error} {!data && <Link href="/account">Open Shopping account</Link>}</p>}
    {notice && <p role="status">{notice}</p>}
    {!data && !error && <p role="status">Checking your BazID account…</p>}
    {data && <>
      <form onSubmit={publish}>
        <label>Listing market<select value={market} onChange={event => setMarket(event.target.value === 'GH' ? 'GH' : 'NG')}>
          <option value="NG">Nigeria</option><option value="GH">Ghana</option>
        </select></label>
        <label>Title<input name="title" required minLength={3} maxLength={100} /></label>
        <label>Description<textarea name="description" required minLength={10} maxLength={1500} /></label>
        <label>Asking price ({markets[market].currency})<input name="price" required type="number" min="0.01" max="20000000" step="0.01" /></label>
        <label>Public contact email<input name="email" required type="email" maxLength={160} /></label>
        <label><span><input name="consent" required type="checkbox" /> Show this email publicly with my listing.</span></label>
        <button type="submit" disabled={busy}>Publish listing</button>
      </form>
      <h2>My listings</h2>
      <ListingCards listings={data.listings} busy={busy} archive={id => {
        if (!busy) void update('/' + id, { method: 'DELETE' }, 'Listing archived.');
      }} />
    </>}
  </>;
}
