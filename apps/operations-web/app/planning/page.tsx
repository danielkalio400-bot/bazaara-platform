'use client';

import { OpsShell } from '../components/OpsShell';
import { useResource } from '../../../../packages/management-console/src/client';
import styles from './planning.module.css';

type Markets = { nigeria: number; ghana: number; combined: number };
type Scenario = { rows: (Markets & { application: string })[]; monthly: Markets; combinedAnnual: number };
const format = new Intl.NumberFormat('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function PlanningPage() {
  const { data, loading, error, refresh } = useResource<Scenario>('revenue-scenario');
  return <OpsShell active="/planning"><main className="ops-reset-main">
    <div className="console-page-heading"><div>
      <h1>Illustrative Revenue Scenario</h1>
      <p>Planning assumptions for Nigeria and Ghana from the 11 November 2026 scope.</p>
    </div><a href="/reports">Recorded service reports →</a></div>
    {loading && <p role="status">Loading the planning scenario…</p>}
    {error && <div className="console-state-error" role="alert"><p>{error}</p><button type="button" className="console-button secondary" onClick={refresh}>Retry</button></div>}
    {data && <>
      <p>All figures are in millions of Nigerian naira (₦M). Ghana amounts are naira equivalents. These hypothetical amounts are for planning only.</p>
      <section className={styles.summary} aria-label="Illustrative totals">
        <div><span>Nigeria monthly</span><strong>₦{format.format(data.monthly.nigeria)}M</strong></div>
        <div><span>Ghana monthly</span><strong>₦{format.format(data.monthly.ghana)}M</strong></div>
        <div><span>Combined monthly</span><strong>₦{format.format(data.monthly.combined)}M</strong></div>
        <div><span>Combined annual</span><strong>₦{format.format(data.combinedAnnual)}M</strong><small>Approximately ₦1.98B</small></div>
      </section>
      <div className={styles.tableRegion} role="region" aria-label="Monthly revenue assumptions by application" tabIndex={0}>
        <table className={styles.table}>
          <caption>Illustrative monthly revenue by application (₦M)</caption>
          <thead><tr><th scope="col">Application</th><th scope="col">Nigeria</th><th scope="col">Ghana</th><th scope="col">Combined</th></tr></thead>
          <tbody>{data.rows.map(row => <tr key={row.application}><th scope="row">{row.application}</th>
            <td>{format.format(row.nigeria)}</td><td>{format.format(row.ghana)}</td><td>{format.format(row.combined)}</td>
          </tr>)}</tbody>
          <tfoot><tr><th scope="row">Total monthly</th><td>{format.format(data.monthly.nigeria)}</td>
            <td>{format.format(data.monthly.ghana)}</td><td>{format.format(data.monthly.combined)}</td></tr></tfoot>
        </table>
      </div>
      <details className="ops-panel">
        <summary>Revenue and profitability assumptions</summary>
        <p>Count Shopping and Marketplace once. Reconcile Wallet and Logistics charges to their source transactions before recognizing revenue. Seller and driver proceeds belong outside platform commission revenue unless the applicable accounting treatment identifies Bazaara as principal.</p>
        <p>Calculate profit separately after refunds, processing fees, incentives, staff, hosting, marketing, taxes and operating and compliance costs. Treat gross transaction value as its own measure.</p>
      </details>
    </>}
  </main></OpsShell>;
}
