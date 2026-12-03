'use client';

import { useState, type CSSProperties, type FormEvent } from 'react';
import type { AdminApplication, AdminDashboard } from '../../../packages/contracts/src/admin-portfolio';
import { ADMIN_DIVISIONS } from '../../../packages/contracts/src/admin-portfolio';
import { ConsoleIcon } from '../../../packages/management-console/src/ConsoleIcon';
import { useResource } from '../../../packages/management-console/src/client';

type OverviewData = { support: { openCases: number; urgentCases: number; breachedCases: number; unassignedCases: number } };
type Verification = { providers: { ninStatus: string; faceStatus: string }; outcomes: { status: string; count: number }[] };
const brandColors: Readonly<Record<string, string>> = {
  shopping: '#0054E9', grocery: '#EBA6BE', food: '#0054E9',
  drive: '#075BFF', 'drive-driver': '#075BFF', logistics: '#FF6B00',
  business: '#B15CFF', analytics: '#F2B72B', 'premium-analytics': '#F2B72B',
  operations: '#8BBCFF', admin: '#075BFF', bazid: '#9B8CFF', wallet: '#00C2B8', workspace: '#27D1D9',
};
const commerceNames = { shopping: 'Shopping', grocery: 'Grocery', food: 'Food' };
const statusText = (value: string) => value.toLowerCase().replaceAll('_', ' ');
const formatCount = (value?: number) => value === undefined ? '—' : value.toLocaleString('en-NG');
const checkedTime = new Intl.DateTimeFormat('en-NG', { hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Lagos' });

export function adminBrandStyle(id: string): CSSProperties | undefined {
  const color = brandColors[id];
  return color ? { '--admin-app-color': color } as CSSProperties : undefined;
}

export function adminMoney(minor: string, currency = 'NGN') {
  const formatted = new Intl.NumberFormat('en-NG', { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const value = BigInt(minor);
  const absolute = value < 0n ? -value : value;
  const unit = absolute / 100n;
  const fraction = String(absolute % 100n).padStart(2, '0');
  const integer = value < 0n && unit === 0n ? -0 : value < 0n ? -unit : unit;
  return formatted.formatToParts(integer).map(part => part.type === 'fraction' ? fraction : part.value).join('');
}

function DashboardFilters({ onApply }: { onApply: (value: string) => void }) {
  const [period, setPeriod] = useState('30');
  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const search = new URLSearchParams();
    for (const [key, value] of new FormData(event.currentTarget)) {
      if (typeof value === 'string' && value.trim()) search.set(key, value.trim());
    }
    onApply(search.toString());
  }

  return <section className="admin-overview-panel admin-report-filters" aria-labelledby="admin-filter-title">
    <h2 id="admin-filter-title"><span className="admin-filter-icon"><ConsoleIcon name="reports" size={20}/></span>Dashboard filters</h2>
    <form className="admin-report-form" onSubmit={apply} onReset={() => { setPeriod('30'); onApply('days=30'); }}>
      <div className="admin-report-fields">
        <label>Period<select name="days" defaultValue="30" onChange={event => setPeriod(event.target.value)}>
          <option value="7">Last 7 days</option><option value="30">Last 30 days</option>
          <option value="90">Last 90 days</option><option value="365">Last 365 days</option>
          <option value="">Custom dates</option>
        </select></label>
        <label>Commerce app<select name="appId"><option value="">All commerce</option>
          {Object.entries(commerceNames).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select></label>
        <label>Country<select name="country"><option value="">All countries</option><option value="NG">Nigeria</option><option value="GH">Ghana</option></select></label>
      </div>
      {!period && <div className="admin-report-more-fields">
        <label>From (WAT)<input name="from" type="date" required/></label>
        <label>Through (WAT)<input name="to" type="date" required/></label>
      </div>}
      <div className="admin-report-footer">
        <details className="admin-report-more">
          <summary><ConsoleIcon name="chevron" size={14}/>State, city and account status</summary>
          <div className="admin-report-more-fields">
            <label>State / region<input name="region" maxLength={100} placeholder="Rivers"/></label>
            <label>City<input name="city" maxLength={100} placeholder="Port Harcourt"/></label>
            <label>Account status<select name="accountStatus"><option value="">All statuses</option>
              <option value="ACTIVE">Active</option><option value="SUSPENDED">Suspended</option><option value="LOCKED">Locked</option>
            </select></label>
          </div>
        </details>
        <div className="admin-report-actions">
          <button type="reset" className="secondary"><ConsoleIcon name="refresh" size={15}/>Reset</button>
          <button type="submit">Apply filters<ConsoleIcon name="arrow" size={16}/></button>
        </div>
      </div>
    </form>
  </section>;
}

export default function AdminOverview() {
  const [filters, setFilters] = useState('days=30');
  const dashboard = useResource<AdminDashboard>('admin/dashboard?' + filters);
  const directory = useResource<{ applications: AdminApplication[] }>('admin/applications?launchScope=approved');
  const overview = useResource<OverviewData>('overview');
  const queue = useResource<{ count: number; records: Array<{ id: string; title: string }> }>('admin/reviews?limit=4');
  const verification = useResource<Verification>('drive-governance');
  const data = dashboard.data;
  const commerce = data?.commerce ?? [];
  const total = commerce.reduce((sum, row) => sum + BigInt(row.grossMinor), 0n);
  const max = commerce.reduce((best, row) => BigInt(row.grossMinor) > best ? BigInt(row.grossMinor) : best, 1n);
  const measures = [
    { label: 'Delivered commerce gross', value: data ? adminMoney(String(total)) : '—', icon: 'payments', tone: 'blue' },
    { label: 'Delivered commerce orders · NGN', value: data ? formatCount(commerce.reduce((sum, row) => sum + row.deliveredOrders, 0)) : '—', icon: 'commerce', tone: 'teal' },
    { label: 'Open cases · platform-wide', value: formatCount(overview.data?.support.openCases), icon: 'work', tone: 'amber' },
    { label: 'Pending approvals · assigned permissions', value: formatCount(queue.data?.count), icon: 'identity', tone: 'violet' },
  ];
  const resources = [['Dashboard', dashboard], ['Support', overview], ['Review queue', queue], ['Verification', verification], ['App directory', directory]] as const;

  return <div className="admin-overview">
    <DashboardFilters onApply={value => value === filters ? dashboard.refresh() : setFilters(value)}/>
    <div className="admin-overview-metrics">
      {measures.map(({ label, value, icon, tone }) => <article key={label} data-admin-tone={tone}>
        <span className="admin-overview-icon"><ConsoleIcon name={icon}/></span>
        <div><span>{label}</span><strong>{value}</strong></div>
      </article>)}
    </div>
    {resources.some(([, resource]) => resource.loading) && <p className="console-loading" role="status">Loading dashboard data…</p>}
    {resources.map(([label, resource]) => resource.error && <div className="notice admin-dashboard-notice" key={label} role="alert">
      <div><strong>{label} unavailable</strong><p>{resource.error}</p></div><button type="button" onClick={resource.refresh}>Retry</button>
    </div>)}
    <div className="admin-overview-grid">
      <section className="admin-overview-panel" data-admin-tone="teal">
        <header><h2><ConsoleIcon name="reports"/> Commerce performance</h2><a href="/analytics">Analytics →</a></header>
        {data && <>
          <h3>Gross from NGN orders delivered in this period</h3>
          <ul className="admin-overview-bars">{commerce.map(row => <li key={row.appId} style={adminBrandStyle(row.appId)}>
            <span>{commerceNames[row.appId]}</span>
            <meter min={0} max={100} value={Number(BigInt(row.grossMinor) * 100n / max)} aria-label={commerceNames[row.appId] + ' share of highest app gross'}/>
            <strong>{adminMoney(row.grossMinor)}</strong>
          </li>)}</ul>
          <div className="table-scroll admin-dashboard-table"><table>
            <thead><tr><th>App</th><th>Placed</th><th>In progress</th><th>Cancelled</th><th>Payment failed</th></tr></thead>
            <tbody>{commerce.map(row => <tr key={row.appId}><th scope="row">{commerceNames[row.appId]}</th>
              <td>{formatCount(row.orders)}</td><td>{formatCount(row.pendingOrders)}</td>
              <td>{formatCount(row.cancelledOrders)}</td><td>{formatCount(row.failedPayments)}</td></tr>)}</tbody>
          </table></div>
          <small>Checked {checkedTime.format(new Date(data.checkedAt))} WAT. Location filters use recorded delivery addresses.</small>
        </>}
      </section>
      <section className="admin-overview-panel" data-admin-tone="amber">
        <header><h2><ConsoleIcon name="work"/> Waiting for review</h2><a href="/approvals">Review queue →</a></header>
        {queue.data && (queue.data.records.length
          ? <ul className="admin-dashboard-queue">{queue.data.records.map(row => <li key={row.id}><a href={'/approvals?record=' + row.id}>{row.title}</a></li>)}</ul>
          : <p>No requests awaiting review.</p>)}
        {overview.data && <><h3>Support · platform-wide</h3><dl>
          <dt>Urgent cases</dt><dd>{formatCount(overview.data.support.urgentCases)}</dd>
          <dt>Breached service targets</dt><dd>{formatCount(overview.data.support.breachedCases)}</dd>
          <dt>Unassigned cases</dt><dd>{formatCount(overview.data.support.unassignedCases)}</dd>
        </dl></>}
      </section>
      <section className="admin-overview-panel" data-admin-tone="violet">
        <header><h2><ConsoleIcon name="identity"/> BazID accounts</h2><a href="/verification">Identity →</a></header>
        {data?.accounts && <dl>
          <dt>Registered accounts</dt><dd>{formatCount(data.accounts.total)}</dd>
          <dt>Active accounts</dt><dd>{formatCount(data.accounts.active)}</dd>
          <dt>Suspended accounts</dt><dd>{formatCount(data.accounts.suspended)}</dd>
          <dt>Identity verified or above</dt><dd>{formatCount(data.accounts.verified)}</dd>
          <dt>New registrations in this period</dt><dd>{formatCount(data.accounts.newRegistrations)}</dd>
        </dl>}
        {data && !data.accounts && <p>Account totals are available by country and account status.</p>}
      </section>
      <section className="admin-overview-panel" data-admin-tone="blue">
        <header><h2><ConsoleIcon name="identity"/> Verification overview</h2><a href="/verification">Details →</a></header>
        {verification.data && <dl><dt>NINAuth</dt><dd>{statusText(verification.data.providers.ninStatus)}</dd>
          <dt>Document and selfie</dt><dd>{statusText(verification.data.providers.faceStatus)}</dd>
          {verification.data.outcomes.map(row => <div key={row.status}><dt>{statusText(row.status)}</dt><dd>{formatCount(row.count)}</dd></div>)}
        </dl>}
      </section>
      <section className="admin-overview-panel admin-overview-apps">
        <header><h2><ConsoleIcon name="apps"/> App divisions</h2><a href="/apps">App directory →</a></header>
        {directory.data && <div className="admin-division-grid">{ADMIN_DIVISIONS.map(division => <details className="admin-division" data-admin-division={division.id} key={division.id} open>
          <summary>{division.name}</summary>
          <ul>{directory.data?.applications.filter(app => app.division === division.id).map(app => <li key={app.id}>
            <a href={'/apps#' + app.id} style={adminBrandStyle(app.id)}>
              <span className="admin-app-mark"><ConsoleIcon name={app.icon} size={16}/></span><span>{app.name}</span>
            </a>
          </li>)}</ul>
        </details>)}</div>}
      </section>
      <section className="admin-overview-panel admin-overview-apps">
        <header><h2><ConsoleIcon name="settings"/> Quick actions</h2></header>
        <div className="admin-overview-actions">
          <a href="/staff">Users and access</a><a href="/policies">Feature policies</a>
          <a href="/audit">Audit logs</a><a href="/finance">Finance</a>
        </div>
      </section>
    </div>
  </div>;
}
