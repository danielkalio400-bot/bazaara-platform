"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { createApiClient } from "../../lib/operations-api";
import { regionSuggestions } from "./region-suggestions";
import styles from "./workspace.module.css";

const api = createApiClient({ baseUrl: "http://operations.invalid" });
const endpoint = "/v1/admin/drive/service-areas";
const categories = ["GO", "COMFORT", "XL", "PREMIUM", "TRAVELLERS"];
type Market = "NG" | "GH";
type Area = {
  id: string; state: string; city: string; name: string; latitude: number; longitude: number; radiusMeters: number;
  categories: string[]; enabled: boolean; hours: { opens: string; closes: string } | null;
  restrictedUntil: string | null; notice: string;
};
type Catalogue = { deploymentMarket: string; areas: Area[]; revision: string | null; enforced: boolean; changes: {
  createdAt: string; actorUserId: string | null; metadata: { after?: Area; reason?: string };
}[] };
const message = (error: unknown) => error instanceof Error ? error.message : "Could not load service areas.";

export default function ServiceAreas() {
  const [market, setMarket] = useState<Market>("NG");
  return <section className={styles.card}><h2>Service-area catalogue</h2>
    <label>Market <select value={market} onChange={event => setMarket(event.target.value as Market)}><option value="NG">Nigeria</option><option value="GH">Ghana</option></select></label>
    <CatalogueEditor key={market} market={market} />
  </section>;
}

function CatalogueEditor({ market }: { market: Market }) {
  const [data, setData] = useState<Catalogue | null>(null);
  const [draft, setDraft] = useState<Area | "new" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const write = useRef<{ serialized: string; key: string } | null>(null);
  const draftId = useRef("");
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    const controller = new AbortController();
    void api.get<Catalogue>(endpoint, { query: { market }, signal: controller.signal, maxRetries: 0 }).then(result => {
      if (!controller.signal.aborted) { setData(result); setError(""); }
    }).catch(error => { if (!controller.signal.aborted) { setError(message(error)); setData(null); } });
    return () => { alive.current = false; controller.abort(); };
  }, [market, reload]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!data || !draft || busy) return;
    setError("");
    setNotice("");
    const form = new FormData(event.currentTarget);
    const value = (name: string) => String(form.get(name) ?? "").trim();
    const opens = value("opens"), closes = value("closes"), restricted = value("restricted");
    if ((opens && !closes) || (!opens && closes)) { setError("Enter both operating hours, or leave them both empty."); return; }
    const area: Area = {
      id: draft === "new" ? draftId.current : draft.id,
      state: value("state"), city: value("city"), name: value("name"),
      latitude: Number(value("latitude")), longitude: Number(value("longitude")), radiusMeters: Number(value("radius")),
      enabled: form.has("enabled"), categories: form.getAll("categories").map(String),
      hours: opens && closes ? { opens, closes } : null,
      restrictedUntil: restricted ? new Date(restricted + "Z").toISOString() : null, notice: value("notice"),
    };
    if (!area.categories.length) { setError("Choose at least one approved ride category."); return; }
    const body = { market, revision: data.revision, area, reason: value("reason") };
    const serialized = JSON.stringify(body);
    if (write.current?.serialized !== serialized) write.current = { serialized, key: crypto.randomUUID() };
    setBusy(true);
    try {
      await api.post(endpoint, body, { idempotencyKey: write.current.key, maxRetries: 0 });
      if (alive.current) { setNotice("Service area saved."); setDraft(null); setReload(value => value + 1); }
    } catch (error) { if (alive.current) setError(message(error)); }
    finally { if (alive.current) setBusy(false); }
  }

  const area = draft && draft !== "new" ? draft : null;
  return <>
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    {!data ? !error && <p role="status">Loading configured areas…</p> : <>
      <p>{data.enforced ? "Bookings use configured coverage boundaries." : "The catalogue is in planning mode. The first approved enabled zone starts coverage enforcement."}</p>
      {market !== data.deploymentMarket && <p>This deployment can prepare this market’s zones. Enabling requires the matching regional deployment.</p>}
      {!data.areas.length && <p>No service areas are configured for this market.</p>}
      <ul className={styles.rows}>{data.areas.map(zone => <li key={zone.id}><strong>{zone.name}</strong> · {zone.city}, {zone.state} · {zone.enabled ? "Enabled" : "Inactive"}
        {zone.restrictedUntil && <> · Restricted until {new Date(zone.restrictedUntil).toLocaleString()}</>}
        <p>{zone.categories.join(", ")} · {(zone.radiusMeters / 1000).toFixed(1)} km radius{zone.hours ? ` · ${zone.hours.opens}–${zone.hours.closes} local` : ""}</p>
        {zone.notice && <p>{zone.notice}</p>}<button type="button" disabled={busy || zone.enabled && market !== data.deploymentMarket} onClick={() => setDraft(zone)}>Edit zone</button></li>)}</ul>
      <div className={styles.actions}><button type="button" disabled={busy} onClick={() => { draftId.current = crypto.randomUUID(); setDraft("new"); }}>Add service area</button>
        <button type="button" disabled={busy} onClick={() => setReload(value => value + 1)}>Refresh</button></div>
      {draft && <form key={area?.id ?? "new"} onSubmit={save} className={styles.form}>
        <h3>{area ? "Edit service area" : "Add service area"}</h3>
        <label>State or region<input name="state" list="drive-state-suggestions" required minLength={2} maxLength={100} defaultValue={area?.state} /></label>
        <datalist id="drive-state-suggestions">{regionSuggestions[market].map(([name]) => <option key={name} value={name} />)}</datalist>
        <label>City<input name="city" list="drive-city-suggestions" required minLength={2} maxLength={100} defaultValue={area?.city} /></label>
        <datalist id="drive-city-suggestions">{regionSuggestions[market].map(([name, city]) => <option key={name} value={city}>{name}</option>)}</datalist>
        <label>Service zone<input name="name" required minLength={2} maxLength={100} defaultValue={area?.name} /></label>
        <label>Centre latitude<input name="latitude" type="number" required min={-90} max={90} step="any" defaultValue={area?.latitude} /></label>
        <label>Centre longitude<input name="longitude" type="number" required min={-180} max={180} step="any" defaultValue={area?.longitude} /></label>
        <label>Radius in metres<input name="radius" type="number" required min={100} max={60000} defaultValue={area?.radiusMeters} /></label>
        <fieldset><legend>Ride categories</legend>{categories.map(category => <label key={category}><input name="categories" type="checkbox" value={category} defaultChecked={area?.categories.includes(category)} /> {category}</label>)}</fieldset>
        <label>Opens (local)<input name="opens" type="time" defaultValue={area?.hours?.opens} /></label>
        <label>Closes (local)<input name="closes" type="time" defaultValue={area?.hours?.closes} /></label>
        <label>Restricted until (UTC)<input name="restricted" type="datetime-local" defaultValue={area?.restrictedUntil?.slice(0,16)} /></label>
        <label>Public availability notice<input name="notice" maxLength={300} defaultValue={area?.notice} /></label>
        <label>Change reason<input name="reason" required minLength={10} maxLength={500} /></label>
        <label><input name="enabled" type="checkbox" defaultChecked={area?.enabled} disabled={market !== data.deploymentMarket} /> Enable approved service area</label>
        <div className={styles.actions}><button disabled={busy}>{busy ? "Saving…" : "Save area"}</button><button type="button" disabled={busy} onClick={() => setDraft(null)}>Close</button></div>
      </form>}
      <details><summary>Change history</summary><ul className={styles.rows}>{data.changes.map((change,index) => <li key={change.createdAt+index}>
        {change.metadata.after?.name} · {change.metadata.reason} · {new Date(change.createdAt).toLocaleString()} · {change.actorUserId}
      </li>)}</ul></details>
    </>}
  </>;
}
