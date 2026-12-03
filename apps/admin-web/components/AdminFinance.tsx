'use client';

import { useState, type FormEvent } from 'react';
import { useLink, useResource } from '../../../packages/management-console/src/client';
import { adminMoney } from './AdminOverview';

type Settlement = { id: string; reference: string; organizationId: string; organizationName: string | null; status: string;
  grossMinor: string; feeMinor: string; netMinor: string; currency: string; createdAt: string };
type Transaction = { id: string; reference: string; kind: string; currency: string; createdAt: string };
type Refund = { id: string; status: string; amountMinor: string; currency: string; createdAt: string };
type FinancePage = { total: number; limit: number; page: number } &
  ({ settlements: Settlement[] } | { transactions: Transaction[] } | { refunds: Refund[] });
const views = [
  { id: 'settlements', title: 'Business settlements', search: 'Settlement reference', columns: ['Reference', 'Business', 'Status', 'Gross', 'Fees', 'Merchant net', 'Created'] },
  { id: 'transactions', title: 'Wallet ledger', search: 'Ledger reference', columns: ['Reference', 'Type', 'Currency', 'Recorded'] },
  { id: 'refunds', title: 'Commerce refunds', search: 'Refund ID', columns: ['Refund ID', 'Status', 'Amount', 'Requested'] },
] as const;
const date = new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium', timeZone: 'Africa/Lagos' });

function buildRows(data: FinancePage) {
  if ('settlements' in data) return data.settlements.map(row => ({
    id: row.id, cells: [row.reference, row.organizationName ?? row.organizationId, row.status,
      adminMoney(row.grossMinor, row.currency), adminMoney(row.feeMinor, row.currency), adminMoney(row.netMinor, row.currency),
      date.format(new Date(row.createdAt))],
  }));
  if ('transactions' in data) return data.transactions.map(row => ({
    id: row.id, cells: [row.reference, row.kind, row.currency, date.format(new Date(row.createdAt))],
  }));
  return data.refunds.map(row => ({
    id: row.id, cells: [row.id, row.status, adminMoney(row.amountMinor, row.currency), date.format(new Date(row.createdAt))],
  }));
}

export default function AdminFinance() {
  const [view, setView] = useState<(typeof views)[number]['id']>('settlements');
  const [filters, setFilters] = useState('');
  const [page, setPage] = useState(1);
  const operations = useLink('operations', 3002, '/pay');
  const spec = views.find(entry => entry.id === view)!;
  const report = useResource<FinancePage>('admin/' + view + '?page=' + page + filters);
  const rows = report.data ? buildRows(report.data) : [];
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const search = new URLSearchParams();
    for (const [key, value] of new FormData(event.currentTarget)) {
      if (typeof value === 'string' && value.trim()) search.set(key, value.trim());
    }
    setPage(1);
    setFilters(search.size ? '&' + search.toString() : '');
  }

  return <section className="panel admin-finance">
    <div className="admin-finance-heading"><h2>{spec.title}</h2>{operations && <a href={operations}>Open Operations finance ↗</a>}</div>
    <div className="admin-record-actions" aria-label="Finance records">
      {views.map(entry => <button key={entry.id} type="button" className="secondary" aria-pressed={entry.id === view}
        onClick={() => { setView(entry.id); setPage(1); setFilters(''); }}>{entry.title}</button>)}
    </div>
    <form className="toolbar" key={view} onSubmit={search} onReset={() => { setPage(1); setFilters(''); }}>
      <label>{spec.search}<input name="q" type="search" maxLength={120}/></label>
      <label>From (WAT)<input name="from" type="date"/></label>
      <label>Through (WAT)<input name="to" type="date"/></label>
      <button type="submit">Apply filters</button><button type="reset" className="secondary">Reset</button>
    </form>
    {report.loading && <p className="console-loading" role="status">Loading finance records…</p>}
    {report.error && <p role="alert">{report.error} <button type="button" onClick={report.refresh}>Retry</button></p>}
    {report.data && (rows.length ? <div className="table-scroll"><table>
      <thead><tr>{spec.columns.map(column => <th key={column} scope="col">{column}</th>)}</tr></thead>
      <tbody>{rows.map(row => <tr key={row.id}>{row.cells.map((value, index) => index === 0
        ? <th key={index} scope="row">{value}</th> : <td key={index}>{value}</td>)}</tr>)}</tbody>
    </table></div> : <p>No finance records match these filters.</p>)}
    {report.data && (report.data.total > report.data.limit || page > 1) &&
      <div className="admin-pagination">
        <button type="button" className="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
        <span>Page {page} · {report.data.total} records</span>
        <button type="button" className="secondary" disabled={page * report.data.limit >= report.data.total || page >= 1000} onClick={() => setPage(page + 1)}>Next</button>
      </div>}
  </section>;
}
