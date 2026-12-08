"use client";

import Link from "next/link";
import { useState } from "react";
import { date, label, LoadState, money, Support, useRecord, write } from "./workspace";

type Activity = { id: string; transactionId: string; reference: string; kind: string; description: string | null; direction: "IN" | "OUT"; amountMinor: number; currency: string; createdAt: string };
type Workspace = { wallet: { currency: string; availableMinor: number; status: string }; security: { pinSet: boolean }; activity: Activity[] };
type Screen = "home" | "card" | "services" | "account" | "activity" | "support";

function Ledger({ rows, report }: { rows: Activity[]; report: (transaction: string) => void }) {
  return <div className="panel list">{rows.map(row => <details key={row.id}>
    <summary><span><strong>{row.description || label(row.kind)}</strong><small>{date(row.createdAt)}</small></span><span className="amount">{row.direction === "OUT" ? "−" : "+"}{money(row.amountMinor, row.currency)}<small>Posted to ledger</small></span></summary>
    <div className="receipt"><span>Reference {row.reference}</span><button onClick={() => report(row.transactionId)}>Report a problem</button></div>
  </details>)}{!rows.length && <p className="empty">No wallet activity yet.</p>}</div>;
}

function Pin({ pinSet, refresh }: { pinSet: boolean; refresh: () => void }) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  return <details className="panel">
    <summary>{pinSet ? "Change transaction PIN" : "Set transaction PIN"}</summary>
    <form className="form receipt" onSubmit={async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const values = new FormData(form);
      if (values.get("pin") !== values.get("confirm")) { setError("The two PINs must match."); return; }
      setBusy(true);
      setError("");
      setStatus("");
      try {
        await write("/v1/pay/security/pin", { password: values.get("password"), pin: values.get("pin") });
        form.reset();
        setStatus("Transaction PIN saved.");
        refresh();
      } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to save the transaction PIN."); }
      finally { setBusy(false); }
    }}>
      <label>BazID password<input type="password" name="password" autoComplete="current-password" required minLength={8} maxLength={200} /></label>
      <label>Six-digit PIN<input type="password" name="pin" inputMode="numeric" pattern="[0-9]{6}" autoComplete="new-password" required /></label>
      <label>Confirm PIN<input type="password" name="confirm" inputMode="numeric" pattern="[0-9]{6}" autoComplete="new-password" required /></label>
      <button disabled={busy}>{busy ? "Saving…" : "Save PIN"}</button>
      {error && <p role="alert">{error}</p>}{status && <p role="status">{status}</p>}
    </form>
  </details>;
}

const tabs = [["home", "⌂", "Home"], ["card", "▤", "Card"], ["services", "▦", "Services"], ["account", "♙", "Account"]] as const;
const actions = ["Add Money", "Transfer", "Withdraw", "Scan", "Bills"];
const services = ["Airtime", "Data", "Electricity", "TV", "Education"];
const paths = { home: "/", card: "/card", services: "/services", account: "/account", activity: "/activity", support: "/support" };

export default function Wallet({ screen }: { screen: Screen }) {
  const records = useRecord<Workspace>("/v1/wallet/workspace");
  const identity = useRecord<{ user: { displayName: string | null } }>(records.data ? "/v1/bazid/me" : "");
  const [hidden, setHidden] = useState(false);
  const owner = identity.data?.user.displayName;
  const [transaction, setTransaction] = useState("");
  const wallet = records.data?.wallet;
  return <div className="shell">
    <header><Link href="/">Bazaara Wallet</Link><Link href="/support" className="square" aria-label="Wallet support">♧</Link></header>
    <main>
      {transaction ? <><button onClick={() => setTransaction("")}>Back to transactions</button><h1>Report a transaction</h1><Support path="/v1/support/cases" channel="WALLET" ledgerTransactionId={transaction} /></> :
      screen === "support" ? <><h1>Wallet support</h1><Support path="/v1/support/cases" channel="WALLET" /></> :
      !records.data ? <LoadState error={records.error} retry={records.refresh} /> :
      screen === "home" && wallet ? <>
        <div className="welcome"><span className="square" aria-hidden="true">◇</span><div><span>Welcome back</span>{owner && <h1>{owner}</h1>}</div></div>
        <section className="balance">
          <div className="between"><span>Available balance</span><button className="quiet" aria-pressed={hidden} onClick={() => setHidden(!hidden)}>{hidden ? "Show" : "Hide"}</button></div>
          <strong>{hidden ? "••••••" : money(wallet.availableMinor, wallet.currency)}</strong>
          <div className="balance-foot"><span>Wallet account status</span><b>{label(wallet.status)}</b></div>
        </section>
        <div className="quick">{actions.map((item, index) => <Link key={item} href={item === "Bills" ? "/services#bills" : `/services#${item.toLowerCase().replaceAll(" ", "-")}`}><span aria-hidden="true">{["+", "→", "↓", "⌗", "▤"][index]}</span>{item}</Link>)}</div>
        <div className="between heading"><h2>Services</h2><Link href="/services">View all ›</Link></div>
        <div className="quick">{services.map((item, index) => <Link key={item} href={`/services#${item.toLowerCase()}`}><span aria-hidden="true">{["▯", "◔", "ϟ", "▣", "◇"][index]}</span>{item}</Link>)}</div>
        <div className="between heading"><h2>Recent transactions</h2><Link href="/activity">View all ›</Link></div>
        <Ledger rows={records.data.activity.slice(0, 4)} report={setTransaction} />
      </> : screen === "activity" ? <><h1>Transaction history</h1><Ledger rows={records.data.activity} report={setTransaction} /></> :
      screen === "account" ? <><h1>Account</h1><section className="panel"><h2>{owner || "Wallet account"}</h2><p>Status {wallet && label(wallet.status)}</p></section><h2>Security</h2><Pin pinSet={records.data.security.pinSet} refresh={records.refresh} /><p><Link href="/support">Account and identity support ›</Link></p></> :
      screen === "card" ? <><h1>Card</h1><section className="panel"><h2>Virtual cards</h2><p>Virtual card issuance is unavailable. Bazaara requires an approved card issuer to offer this service.</p><Link href="/support">Card support ›</Link></section></> :
      <><h1>Services &amp; bills</h1><div className="panel list">{[...actions, ...services, "Payment requests"].map(item => <section className="service-row" key={item} id={item.toLowerCase().replaceAll(" ", "-")}><strong>{item}</strong><small>Unavailable in this build</small></section>)}</div></>}
    </main>
    <nav aria-label="Wallet navigation">{tabs.map(([tab, icon, title]) => <Link key={tab} href={paths[tab]} aria-current={screen === tab ? "page" : undefined}><span aria-hidden="true">{icon}</span>{title}</Link>)}</nav>
  </div>;
}
