"use client";
import SeasonalProgramme from './SeasonalProgramme';
import management from "./seasonal-management.module.css";

import { useState } from "react";
import { driveSeasonalArtworkURL, DRIVE_CELEBRATIONS, DRIVE_SEASONAL_PRESENTATION, driveSeasonalVariables, DRIVE_SEASONAL_DESIGN, type DriveCelebration, type DriveSeasonalRelease } from "@bazaara/contracts";
import { createApiClient } from "../../lib/operations-api";

const api = createApiClient({ baseUrl: "http://localhost:4000" });
const path = "/v1/admin/drive/seasonal";
const errorMessage = (error: unknown) => error instanceof Error ? error.message : "The seasonal schedule could not be loaded.";

export default function SeasonalSchedules() {
  const [control,setControl]=useState<{market:string;suspended:boolean;version:number}|null>(null);
  const [revisions, setRevisions] = useState<DriveSeasonalRelease[]>([]);
  const [scope, setScope] = useState({ market: "NG", localDate: "" });
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [celebration, setCelebration] = useState<DriveCelebration>(DRIVE_CELEBRATIONS[0]);
  const preview = DRIVE_SEASONAL_PRESENTATION[celebration];

  async function query() {
    const result = await api.get<{ revisions: DriveSeasonalRelease[] }>(path, { query: scope, cache: "no-store" });
    setRevisions(result.revisions);
    setLoaded(true);
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setMessage("");
    try { await action(); } catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }

  return <section aria-labelledby="drive-seasonal-heading">
    <h2 id="drive-seasonal-heading">Seasonal schedules</h2><SeasonalProgramme market={scope.market}/>
    <section className={management.root} aria-label="Regional emergency rollback">
      <h3>Regional emergency rollback</h3>
      <button disabled={busy} onClick={()=>void run(async()=>{const value=await api.get<{control:{market:string;suspended:boolean;version:number}}>(path+'/control',{query:{market:scope.market},cache:'no-store'});setControl(value.control);})}>Load regional control</button>
      {control?.market===scope.market&&<form onSubmit={event=>{event.preventDefault();const data=new FormData(event.currentTarget);void run(async()=>{const value=await api.post<{control:{market:string;suspended:boolean;version:number}}>(path+'/control',{market:scope.market,suspended:!control.suspended,version:control.version,reason:String(data.get('reason'))},{idempotencyKey:crypto.randomUUID(),maxRetries:0});setControl(value.control);setMessage(value.control.suspended?'Standard branding restored; seasonal audio suspended. Connected apps reconcile within 30 seconds.':'Approved seasonal scheduling resumed.');});}}>
        <p>{control.suspended?'Seasonal visuals and audio are suspended.':'Approved seasonal scheduling is enabled.'}</p>
        <label>Reason<input name="reason" minLength={10} maxLength={500} required/></label>
        <button disabled={busy}>{control.suspended?'Resume approved schedule':'Roll back to standard branding'}</button>
      </form>}
      <p>Does not affect bookings, dispatch or payments. Offline devices reconcile on reconnect; approved cached themes still expire locally.</p>
    </section>
    <form onSubmit={event => { event.preventDefault(); void run(query); }}>
      <label>Market <select value={scope.market} disabled={busy} onChange={event => {
        setLoaded(false);
        setScope({ ...scope, market: event.target.value });
      }}><option value="NG">Nigeria</option><option value="GH">Ghana</option></select></label>
      <label>Local date <input type="date" required value={scope.localDate} disabled={busy} onChange={event => {
        setLoaded(false);
        setScope({ ...scope, localDate: event.target.value });
      }}/></label>
      <button disabled={busy}>Load schedules</button>
    </form>
    {loaded && <>
      <ul>{revisions.map(row => <li key={row.id + ':' + row.version}>
        {row.event.replaceAll("-", " ")} · version {row.version} · {row.state.toLowerCase()} · priority {row.priority}
      </li>)}</ul>
      {!revisions.length && <p>No schedules are recorded for this date.</p>}
      <form onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const celebration = String(data.get("celebration"));
        const action = String(data.get("decision"));
        const previous = revisions.find(row => row.event === celebration);
        void run(async () => {
          await api.post(path + '/' + action, {
            ...scope, event: celebration, reason: String(data.get("reason")),
            version: previous?.version ?? 0, priority: action === 'withdraw' ? previous?.priority ?? 0 : Number(data.get("priority")),
            reviewed: Object.fromEntries(['mothersDay', 'easterSunday', 'christmasDay'].flatMap(key => {
              const value = data.get(key);
              return value ? [[key, value]] : [];
            })),
          });
          await query();
          setMessage(action === 'withdraw' ? 'Schedule withdrawn.' : 'Schedule approved.');
        });
      }}>
        <label>Celebration <select name="celebration" value={celebration} onChange={event => setCelebration(event.target.value as DriveCelebration)}>
          {DRIVE_CELEBRATIONS.map(event => <option key={event} value={event}>{DRIVE_SEASONAL_PRESENTATION[event].label}</option>)}
        </select></label>
        <div style={{...driveSeasonalVariables(celebration), backgroundImage:driveSeasonalArtworkURL(celebration),backgroundRepeat:'no-repeat',backgroundPosition:'right center',backgroundSize:'96px',border: '1px solid var(--drive-seasonal-accent)', borderRadius: 12, padding: 16, backgroundColor: 'var(--drive-seasonal-background)', color: 'var(--drive-seasonal-accent)'} as import('react').CSSProperties} aria-label="Unpublished seasonal colour preview">
          <strong>{DRIVE_SEASONAL_DESIGN[celebration].ornament} {preview.label}</strong>
          <p>Rider, Driver, Settings and website colour treatment</p>
          <button type="button" disabled style={{background: 'var(--drive-seasonal-accent)',color: 'var(--drive-seasonal-on-accent)'}}>Button preview</button>
          <p>Preview only. The active release follows the approved regional schedule.</p>
        </div>
        <p style={{ borderInlineStart: '.2em solid ' + preview.accent, paddingInlineStart: '.6em' }}>{preview.label}</p>
        <label>Decision <select name="decision"><option value="approve">Approve</option><option value="withdraw">Withdraw</option></select></label>
        <label>Priority <input type="number" name="priority" min="0" max="100" defaultValue="0" required/></label>
        <details><summary>Reviewed local dates</summary>
          <label>Mother’s Day <input type="date" name="mothersDay"/></label>
          <label>Easter Sunday <input type="date" name="easterSunday"/></label>
          <label>Christmas Day <input type="date" name="christmasDay"/></label>
        </details>
        <label>Decision reason <input name="reason" minLength={10} maxLength={500} required/></label>
        <button disabled={busy}>Save decision</button>
      </form>
    </>}
    {busy && <p role="status">Contacting Platform API…</p>}
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
