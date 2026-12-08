'use client';

import {DriveSkeleton,SkeletonBlock} from './DriveSkeleton';
import { useState } from 'react';
import type { DriveDriverWalletContract } from '@bazaara/contracts';
import type { Detail } from './model';
import { money } from './model';
import { RouteSummary } from './Trip';
import { Button, Header, Icon, Modal, Notice } from './ui';

export type DriverEarningsData = Pick<DriveDriverWalletContract, 'currency' | 'payoutAvailableMinor' | 'reconciled'> & {
  pendingFareMinor: number;
  entries: Omit<DriveDriverWalletContract['entries'][number], 'metadata'>[];
};

type Activity = 'all' | 'rides' | 'transfers';
const activityFilters: { id: Activity; label: string }[] = [
  { id: 'all', label: 'All activity' }, { id: 'rides', label: 'Trip credits' }, { id: 'transfers', label: 'Wallet transfers' },
];
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function activityLabel(type: string) {
  if (type === 'RIDE_EARNINGS') return 'Trip earnings';
  if (type === 'PAYOUT_TO_BAZAARA_WALLET') return 'Moved to Bazaara Wallet';
  return type.toLowerCase().replaceAll('_', ' ').replace(/^./, letter => letter.toUpperCase());
}

export default function DriverEarnings({ earnings, today, latest, busy, error, notice, onDismissNotice, loadingError, dashboardLoading,
  payoutOpen, onPayout, onConfirm, onClose, onWallet, onReceipt, onRetry }: {
  earnings: DriverEarningsData | null;
  today?: { earningsMinor: number; trips: number };
  latest?: Detail | null;
  busy: boolean;
  error: string;
  notice: string;
  onDismissNotice: () => void;
  loadingError: string;
  dashboardLoading: boolean;
  payoutOpen: boolean;
  onPayout: () => void;
  onConfirm: (amountMinor: number) => void;
  onClose: () => void;
  onWallet: () => void;
  onReceipt: (ride: Detail) => void;
  onRetry: () => void;
}) {
  const [filter, setFilter] = useState<Activity>('all');
  const [transferAmount, setTransferAmount] = useState(0);
  const balance = earnings?.payoutAvailableMinor ?? 0;
  const canTransfer = Boolean(earnings?.reconciled && balance > 0 && !loadingError);
  const entries = earnings?.entries.filter(entry => filter === 'all' ||
    entry.type === (filter === 'rides' ? 'RIDE_EARNINGS' : 'PAYOUT_TO_BAZAARA_WALLET')) ?? [];
  const currency = earnings?.currency ?? latest?.pricing.currency;
  const balanceChanged = !canTransfer || balance !== transferAmount;

  return <section className="d-settings dd-earnings" aria-label="Driver earnings">
    <Header title="Earnings"/>
    <div className="d-settings-body dd-earnings-body">
      {error && <Notice error>{error}</Notice>}
      {notice && <aside className="d-audio-toast" role="status"><span><strong>{notice}</strong></span><button type="button" aria-label="Dismiss notification" onClick={onDismissNotice}>×</button></aside>}
      {loadingError && <div className="dd-panel"><Notice error>{loadingError}</Notice><Button secondary onClick={onRetry}>Refresh earnings</Button></div>}
      <section className="dd-balance" aria-label="Available earnings">
        <span className="dd-eyebrow"><Icon name="wallet"/> Available earnings</span>
        <strong>{earnings ? money(balance, currency) : loadingError ? 'Unavailable' : <span role="status" aria-label="Loading available earnings"><SkeletonBlock width={146} height={35}/></span>}</strong>
        {earnings&&loadingError&&<small className="dd-caption">Last confirmed balance</small>}
      <dl className="dd-earnings-stats">
        <div><dt>Earned today</dt><dd>{today ? money(today.earningsMinor, currency) : dashboardLoading ? <SkeletonBlock width={72}/> : '—'}</dd></div>
        <div><dt>Trips today</dt><dd>{today?.trips ?? (dashboardLoading ? <SkeletonBlock width={36}/> : '—')}</dd></div>
      </dl>
        <div className="dd-balance-actions">
          <Button busy={busy} disabled={busy || !canTransfer} onClick={() => { setTransferAmount(balance); onPayout(); }}>Move to Wallet</Button>
          <Button secondary onClick={onWallet}>Open Bazaara Wallet</Button>
        </div>
        {earnings && !earnings.reconciled && <Notice error>Balance review is required before payout. Contact support.</Notice>}
      </section>

      <section className="dd-panel">
        <h2>Latest completed trip</h2>
        {latest ? <>
          <RouteSummary detail={latest}/>
          <dl className="dd-breakdown">
            <div><dt>Trip fare</dt><dd>{money(latest.pricing.totalMinor, latest.pricing.currency)}</dd></div>
            <div><dt>Bazaara commission ({(latest.pricing.platformFeeBps ?? 1500) / 100}%)</dt><dd>−{money(latest.ride.platformChargeMinor, latest.pricing.currency)}</dd></div>
            <div><dt>Your earnings</dt><dd>{money(latest.ride.driverEarningsMinor, latest.pricing.currency)}</dd></div>
          </dl>
          <Button secondary disabled={busy} onClick={() => onReceipt(latest)}>View receipt</Button>
        </> : dashboardLoading?<DriveSkeleton label="Loading latest trip" shape="vehicle" rows={1}/>:<p className="dd-caption">{today ? 'No completed trips yet.' : 'The latest trip is unavailable.'}</p>}
      </section>
      <section className="dd-panel">
        <h2>Recent earnings activity</h2>
        <div className="dd-filters" aria-label="Filter earnings activity">
          {activityFilters.map(item => <button type="button" key={item.id} aria-pressed={filter === item.id} onClick={() => setFilter(item.id)}>{item.label}</button>)}
        </div>
        {!earnings&&!loadingError?<DriveSkeleton label="Loading earnings activity"/>:entries.length > 0 ? <ol className="dd-ledger">
          {entries.map(entry => <li key={entry.id}>
            <div><strong>{activityLabel(entry.type)}</strong><time dateTime={entry.createdAt}>{dateFormat.format(new Date(entry.createdAt))}</time></div>
            <strong data-credit={entry.amountMinor > 0}>{entry.amountMinor > 0 ? '+' : ''}{money(entry.amountMinor, currency)}</strong>
          </li>)}
        </ol> : <p className="dd-caption">{earnings ? 'No matching activity.' : 'Activity is unavailable.'}</p>}
      </section>
    </div>
    {payoutOpen && <Modal title="Move earnings to Wallet" onClose={onClose}>
      <p>Move {money(transferAmount, currency)} from settled Drive earnings to Bazaara Wallet?</p>
      {error && <Notice error>{error}</Notice>}
      {balanceChanged && <Notice>Your available balance changed. Close this window and review the updated amount.</Notice>}
      <Button busy={busy} disabled={busy || balanceChanged} onClick={() => onConfirm(transferAmount)}>Confirm transfer</Button>
    </Modal>}
  </section>;
}
