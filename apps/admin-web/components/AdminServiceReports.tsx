'use client';

import { useState } from 'react';
import { useResource } from '../../../packages/management-console/src/client';
import { adminMoney } from './AdminOverview';
import { exportAdminCsv } from './AdminInsights';

type Row = Array<string | number>;
function ReportTable({ columns, rows, empty }: { columns: string[]; rows: Row[]; empty: string }) {
  if (rows.length === 0) return <p>{empty}</p>;
  return <div className="table-scroll"><table>
    <thead><tr>{columns.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
    <tbody>{rows.map((row, index) => <tr key={index}>{row.map((value, position) => position === 0
      ? <th key={position} scope="row">{value}</th>
      : <td key={position}>{value}</td>)}</tr>)}</tbody>
  </table></div>;
}

function LoadState({ loading, error, refresh }: { loading: boolean; error: string; refresh: () => void }) {
  if (loading) return <p className="console-loading" role="status">Loading report…</p>;
  if (error) return <div className="notice" role="alert"><p>{error}</p><button type="button" onClick={refresh}>Retry</button></div>;
  return null;
}

const localDate = new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium', timeZone: 'Africa/Lagos' });
const title = (value: string) => value.replaceAll('_', ' ').toLowerCase().replace(/^./, initial => initial.toUpperCase());

type LedgerReport = {
  from: string;
  to: string;
  currencies: Array<{ currency: string; creditsMinor: string; debitsMinor: string; netMinor: string }>;
};
export function LedgerRevenue() {
  const [filters, setFilters] = useState('');
  const report = useResource<LedgerReport>('admin/revenue?' + filters);
  const data = report.data;
  return <section className="panel">
    <h2>Wallet ledger fee revenue</h2>
    <p>Credits and debits on platform fee revenue accounts, grouped by currency.</p>
    <form className="toolbar" onSubmit={event => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      const query = new URLSearchParams();
      for (const key of ['from', 'to']) {
        const date = fields.get(key);
        if (typeof date === 'string' && date) query.set(key, date);
      }
      if (filters === query.toString()) report.refresh();
      else setFilters(query.toString());
    }} onReset={() => setFilters('')}>
      <label>Revenue start (WAT)<input type="date" name="from"/></label>
      <label>Revenue end (WAT)<input type="date" name="to"/></label>
      <button type="submit">Apply revenue dates</button>
      <button type="reset" className="secondary">Reset revenue dates</button>
      <button type="button" disabled={!data?.currencies.length} onClick={() => {
        if (!data) return;
        exportAdminCsv('Bazaara-Wallet-Fee-Revenue.csv', [
          ['Currency', 'Credits (minor)', 'Debits (minor)', 'Net (minor)', 'From (UTC)', 'Until (UTC, exclusive)'],
          ...data.currencies.map(row => [row.currency, row.creditsMinor, row.debitsMinor, row.netMinor, data.from, data.to]),
        ]);
      }}>Export revenue</button>
    </form>
    <LoadState {...report}/>
    {data && <><p>{localDate.format(new Date(data.from))} – {localDate.format(new Date(Date.parse(data.to) - 1))}</p>
      <ReportTable columns={['Currency', 'Credits', 'Debits', 'Net fees']}
        rows={data.currencies.map(row => [row.currency, ...[row.creditsMinor, row.debitsMinor, row.netMinor].map(value => adminMoney(value, row.currency))])}
        empty="No fee revenue entries in this period."/>
    </>}
  </section>;
}

type RegionalReport = { total: number; limit: number; regions: Array<{ region: string; vertical: string; currency: string; enabled: boolean; timezone: string }> };
export function RegionalSettings() {
  const [page, setPage] = useState(1);
  const [region, setRegion] = useState('');
  const query = new URLSearchParams({ page: String(page) });
  if (region) query.set('region', region);
  const report = useResource<RegionalReport>('admin/regions?' + query);
  return <section className="panel">
    <h2>Regional configuration</h2>
    <div className="toolbar">
      <label>Region<select value={region} onChange={event => { setPage(1); setRegion(event.target.value); }}>
        <option value="">All regions</option><option value="NG">Nigeria</option><option value="GH">Ghana</option>
      </select></label>
    </div>
    <LoadState {...report}/>
    {report.data && <>
      <ReportTable columns={['Region', 'Service', 'Currency', 'Time zone', 'Availability']}
        rows={report.data.regions.map(row => [row.region, row.vertical, row.currency, row.timezone, row.enabled ? 'Enabled' : 'Disabled'])}
        empty="No regional records match this filter."/>
      {(page > 1 || report.data.total > report.data.limit) && <div className="admin-pagination">
        <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
        <span>Page {page} · {report.data.total} records</span>
        <button type="button" disabled={page >= 1000 || page * report.data.limit >= report.data.total} onClick={() => setPage(page + 1)}>Next</button>
      </div>}
    </>}
  </section>;
}

export function IntegrationStatus() {
  const report = useResource<{ connections: Array<{ name: string; status: string }> }>('admin/connections');
  return <section className="panel"><h2>Provider configuration</h2>
    <p>Configuration comes from the Platform API. Database reachability is checked in <a href="/monitoring">Monitoring</a>.</p>
    <LoadState {...report}/>
    {report.data && <ReportTable columns={['Provider', 'Configuration']}
      rows={report.data.connections.map(row => [row.name, title(row.status)])} empty="No provider configurations returned."/>}
  </section>;
}

export function NotificationReport() {
  const report = useResource<{ deliveries: Array<{ channel: string; status: string; count: number }> }>('admin/notifications');
  return <section className="panel"><h2>Notification delivery</h2><p>Delivery records created in the last 30 days.</p>
    <LoadState {...report}/>
    {report.data && <ReportTable columns={['Channel', 'Status', 'Deliveries']}
      rows={report.data.deliveries.map(row => [title(row.channel), title(row.status), row.count])}
      empty="No notification deliveries recorded in this period."/>}
  </section>;
}

export function IncidentReports() {
  const signals = useResource<{ signals: Array<{ severity: string; status: string; count: number }> }>('admin/security');
  const emergency = useResource<{ total: number; incidents: Array<{ title: string; appId: string; market: string; severity: string }> }>('admin/emergency?limit=5');
  return <div className="admin-workspace-grid">
    <section className="panel"><h2>Open risk signals</h2><LoadState {...signals}/>
      {signals.data && <ReportTable columns={['Severity', 'Status', 'Signals']}
        rows={signals.data.signals.map(row => [title(row.severity), title(row.status), row.count])}
        empty="No open or acknowledged risk signals."/>}
    </section>
    <section className="panel"><h2>High and critical incidents</h2><LoadState {...emergency}/>
      {!!emergency.data?.total && <p>{emergency.data.total} open across the platform. Showing the latest five.</p>}
      {emergency.data && <ReportTable columns={['Incident', 'App', 'Market', 'Severity']}
        rows={emergency.data.incidents.map(row => [row.title, row.appId, row.market, title(row.severity)])}
        empty="No open high or critical incidents."/>}
    </section>
  </div>;
}
