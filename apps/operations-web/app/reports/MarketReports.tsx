'use client';

import { useState } from 'react';
import { useResource } from '../../../../packages/management-console/src/client';

type MarketReport = {
  country: 'NG' | 'GH';
  days: number;
  shopping: number;
  grocery: number;
  food: number;
  newBusinesses: number;
  supportOpened: number;
  supportResolved: number;
};

const markets = { NG: 'Nigeria', GH: 'Ghana' } as const;

function MarketResults({ country, days }: { country: keyof typeof markets; days: number }) {
  const { data, error, loading, refresh } = useResource<MarketReport>(`market-report?country=${country}&days=${days}`);
  const report = data?.country === country && data.days === days ? data : null;
  return <>
    {loading && <p role="status">Loading {markets[country]} activity…</p>}
    {error && <p role="alert">{error}</p>}
    {report && <dl className="ops-report-values">
      <dt>Delivered Shopping orders</dt><dd>{report.shopping}</dd>
      <dt>Delivered Grocery orders</dt><dd>{report.grocery}</dd>
      <dt>Delivered Food orders</dt><dd>{report.food}</dd>
      <dt>New businesses</dt><dd>{report.newBusinesses}</dd>
      <dt>Support cases opened</dt><dd>{report.supportOpened}</dd>
      <dt>Support cases resolved</dt><dd>{report.supportResolved}</dd>
    </dl>}
    <button className="console-button secondary" type="button" onClick={refresh} disabled={loading}>Refresh market activity</button>
  </>;
}

export function MarketReports({ days }: { days: number }) {
  const [country, setCountry] = useState<keyof typeof markets>('NG');
  const [open, setOpen] = useState(false);
  return <details className="ops-panel" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Recorded activity by market</summary>
    {open && <>
      <div className="ops-workspace-actions"><label>Market <select value={country} onChange={event => setCountry(event.target.value === 'GH' ? 'GH' : 'NG')}>
        <option value="NG">Nigeria</option><option value="GH">Ghana</option>
      </select></label></div>
      <p className="console-muted">Orders are attributed by the seller’s registered country. An order with sellers in both markets may appear in both views. Support cases use their recorded region.</p>
      <MarketResults key={`${country}:${days}`} country={country} days={days} />
    </>}
  </details>;
}
