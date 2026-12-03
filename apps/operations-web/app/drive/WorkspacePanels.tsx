"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { createApiClient } from "../../lib/operations-api";
import styles from "./workspace.module.css";

const api = createApiClient({ baseUrl: "http://operations.invalid" });
const failure = (error: unknown) => error instanceof Error ? error.message : "Could not complete the request.";
const label = (value: string) => value.toLowerCase().replaceAll("_", " ");

type Dispatch = {
  searches: { id: string; matchingAttempt: number; createdAt: string; dispatchOffers: { status: string }[] }[];
  available: number; pending: number; verified: number; vehicles: number; noDriver: number; dispatchErrors: number;
  totalRides: number; endedWithoutCompletion: number; offerCounts: Record<string, number>; rideCounts: Record<string, number>;
  acceptanceRate: number | null; meanMatchingSeconds: number | null; meanResponseSeconds: number | null; meanApprovalSeconds: number | null; assignments: number;
};
const duration = (seconds: number | null) => seconds === null ? "—" : Math.round(seconds) + " s";

export function DispatchPanel({ onTrip, mode }: { onTrip: (id: string) => void; mode: "overview" | "rides" | "reports" }) {
  const [snapshot, setSnapshot] = useState<Dispatch | null>(null);
  const [error, setError] = useState("");
  const [days, setDays] = useState(7);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const request = new AbortController();
    setSnapshot(null);
    setError("");
    const load = () => api.get<Dispatch>("/v1/admin/drive/dispatch", { query: { days }, signal: request.signal, maxRetries: 0 })
      .then(result => { if (!request.signal.aborted) { setSnapshot(result); setError(""); } })
      .catch(cause => { if (!request.signal.aborted) { setError(failure(cause)); setSnapshot(null); } });
    void load();
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, 30_000);
    return () => { request.abort(); window.clearInterval(timer); };
  }, [days, refresh]);
  return <section className={styles.card}>
    <h2>{mode === "reports" ? "Ride and driver activity" : "Dispatch status"}</h2>
    <div className={styles.actions}>
      <label>Reporting window <select value={days} onChange={event => setDays(Number(event.target.value))}><option value={1}>Last day</option><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option></select></label>
      <button type="button" onClick={() => setRefresh(value => value + 1)}>Refresh</button>
    </div>
    {error ? <p role="alert">{error}</p> : !snapshot ? <p role="status">Loading Drive activity…</p> : <>
      {mode === "overview" && <dl className={styles.overviewMetrics}>
        {([
          ["Eligible online drivers", snapshot.available],
          ["Approved active vehicles", snapshot.vehicles],
          ["Rides requested", snapshot.totalRides],
          ["Pending drivers", snapshot.pending],
        ] as const).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value.toLocaleString("en-NG")}</dd></div>)}
      </dl>}
      <details open={mode !== "overview"}><summary>Dispatch metrics</summary>
      <dl className={styles.metrics}>
        {([
          ["Rides requested", snapshot.totalRides], ["Completed rides", snapshot.rideCounts.COMPLETED ?? 0],
          ["Ended without completion", snapshot.endedWithoutCompletion], ["Approved online drivers with current documents", snapshot.available],
          ["Pending drivers", snapshot.pending], ["Verified applications", snapshot.verified], ["Approved active vehicles", snapshot.vehicles],
          ["Successful assignments", snapshot.assignments], ["Declined offers", snapshot.offerCounts.DECLINED ?? 0], ["Timed-out offers", snapshot.offerCounts.EXPIRED ?? 0],
          ["No-driver results", snapshot.noDriver], ["Recorded dispatch errors", snapshot.dispatchErrors], ["Acceptance rate", snapshot.acceptanceRate === null ? "—" : Math.round(snapshot.acceptanceRate * 100) + "%"],
          ["Average matching time", duration(snapshot.meanMatchingSeconds)], ["Average response time", duration(snapshot.meanResponseSeconds)],
          ["Average approval time", duration(snapshot.meanApprovalSeconds)],
        ] as const).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}
      </dl></details>
      {mode !== "reports" && <details open={mode === "rides"}><summary>Active searches (up to 50)</summary>
        {!snapshot.searches.length ? <p>No active ride searches.</p> : <ul className={styles.rows}>{snapshot.searches.map(search => <li key={search.id}>
          <button type="button" onClick={() => onTrip(search.id)}>Open ride {search.id.slice(0,10)}</button>
          <p>{search.matchingAttempt} dispatch attempts · {search.dispatchOffers[0] ? label(search.dispatchOffers[0].status) : "No offer sent"}</p>
        </li>)}</ul>}
      </details>}
    </>}
  </section>;
}

type Rider = { id: string; displayName: string | null; status: string; verificationLevel: string; rideCount: number;
  rides: { id: string; status: string; createdAt: string; fareFundingStatus: string }[] };
export function RiderDirectory({ onTrip }: { onTrip: (id: string) => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Rider[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  async function search(event: FormEvent) {
    event.preventDefault();
    active.current?.abort();
    const request = new AbortController();
    active.current = request;
    setBusy(true);
    setResults(null);
    setError("");
    try {
      const result = await api.get<{ riders: Rider[] }>("/v1/admin/drive/riders", { query: { q: query.trim() }, signal: request.signal, maxRetries: 0 });
      if (!request.signal.aborted) setResults(result.riders);
    } catch (cause) { if (!request.signal.aborted) setError(failure(cause)); }
    finally { if (!request.signal.aborted) setBusy(false); }
  }
  return <section className={styles.card}><h2>Find a rider</h2>
    <form className={styles.actions} onSubmit={search}><label>Rider name or account ID <input required type="search" minLength={2} maxLength={120} value={query} onChange={event => setQuery(event.target.value)} /></label><button disabled={busy}>{busy ? "Searching…" : "Search"}</button></form>
    {error && <p role="alert">{error}</p>}
    {results?.length === 0 && <p role="status">No matching riders with Drive trip records.</p>}
    {results?.map(rider => <details key={rider.id}><summary>{rider.displayName || rider.id} · {label(rider.status)} · {rider.rideCount} rides</summary>
      <p>Account {rider.id} · {label(rider.verificationLevel)}</p>
      <ul className={styles.rows}>{rider.rides.map(ride => <li key={ride.id}>
        <button type="button" onClick={() => onTrip(ride.id)}>Ride {ride.id.slice(0,10)}</button> {label(ride.status)} · {label(ride.fareFundingStatus)} · {new Date(ride.createdAt).toLocaleDateString()}
      </li>)}</ul>
    </details>)}
    <div className={styles.actions}><a href="/support?category=DRIVE">Drive support cases</a><a href="/risk">Risk and fraud review</a></div>
  </section>;
}
