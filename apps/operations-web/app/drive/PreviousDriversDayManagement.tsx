"use client";

import { useEffect, useState } from "react";
import { createApiClient } from "../../lib/operations-api";

const api = createApiClient({ baseUrl: "http://operations.invalid" });
const base = "/v1/admin/drive/recognition";
type Nomination = { id: string; version: number; driverUserId: string; statement: string; state: string };
type Programme = { id: string; version: number; title: string; state: string; year: number; hostCity: string;
  selectionPolicy: string; travelTerms: string; nominations: Nomination[] };

export default function DriversDayManagement() {
  const [rows, setRows] = useState<Programme[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function load() {
    const result = await api.get<{ programmes: Programme[] }>(base, { cache: "no-store" });
    setRows(result.programmes);
  }
  useEffect(() => { void load().catch(cause => setError(String(cause))); }, []);
  async function write(path: string, body: unknown) {
    setBusy(true);
    setError("");
    try {
      await api.post(base + path, body, { idempotencyKey: crypto.randomUUID(), maxRetries: 0 });
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Programme could not be saved."); }
    finally { setBusy(false); }
  }
  return <section>
    <h2>Bazaara Drivers’ Day</h2>
    <p>September 30 programmes require confirmed selection and travel terms before independent approval.</p>
    {error && <p role="alert">{error}</p>}
    <button disabled={busy} onClick={() => void load().catch(cause => setError(String(cause)))}>Refresh programmes</button>
    <details><summary>Create programme draft</summary>
      <form onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        void write("", {
          year: Number(data.get("year")), title: String(data.get("title")), hostCity: String(data.get("hostCity")),
          selectionPolicy: String(data.get("selectionPolicy")), travelTerms: String(data.get("travelTerms")),
          reason: String(data.get("reason")),
        });
      }}>
        <label>Year<input name="year" type="number" min={new Date().getFullYear()} max={new Date().getFullYear()+2} required/></label>
        <label>Programme title<input name="title" minLength={3} maxLength={120} required/></label>
        <label>Confirmed host city<select name="hostCity"><option>Lagos</option><option>Abuja</option></select></label>
        <label>Approved selection policy<textarea name="selectionPolicy" minLength={10} maxLength={2000} required/></label>
        <label>Confirmed travel coverage and arrangements<textarea name="travelTerms" minLength={10} maxLength={2000} required/></label>
        <label>Draft reason<input name="reason" minLength={10} maxLength={2000} required/></label>
        <button disabled={busy}>Create draft</button>
      </form>
    </details>
    {!rows.length && <p>No programmes were returned.</p>}
    {rows.map(row => <details key={row.id}><summary>{row.title} · {row.year} · {row.state.toLowerCase()}</summary>
      <p>{row.hostCity} · September 30</p>
      <h3>Selection policy</h3><p style={{ whiteSpace: "pre-line" }}>{row.selectionPolicy}</p>
      <h3>Travel arrangements</h3><p style={{ whiteSpace: "pre-line" }}>{row.travelTerms}</p>
      {["DRAFT","APPROVED"].includes(row.state) && <form onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        void write('/' + row.id + '/decision', { version: row.version,
          decision: row.state === 'DRAFT' ? 'APPROVED' : 'WITHDRAWN', reason: String(data.get('reason')) });
      }}>
        <label>Review reason<input name="reason" required minLength={10} maxLength={2000}/></label>
        <button disabled={busy}>{row.state === "DRAFT" ? "Approve programme" : "Withdraw programme"}</button>
      </form>}
      <h3>Nominations</h3>
      {!row.nominations.length && <p>No nominations were returned.</p>}
      {row.nominations.map(nomination => <article key={nomination.id}>
        <p>{nomination.driverUserId} · {nomination.state.toLowerCase()}</p><p>{nomination.statement}</p>
        {row.state === 'APPROVED' && nomination.state === 'NOMINATED' && <form onSubmit={event => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          void write('/nominations/' + nomination.id + '/decision', {
            version: nomination.version, decision: String(data.get('decision')), reason: String(data.get('reason')),
          });
        }}>
          <label>Selection decision<select name="decision"><option value="INVITED">Invite</option><option value="DECLINED">Decline</option></select></label>
          <label>Policy-based assessment<input name="reason" minLength={10} maxLength={2000} required/></label>
          <button disabled={busy}>Record selection</button>
        </form>}
      </article>)}
    </details>)}
  </section>;
}
