"use client";

import { useCallback, useEffect, useState } from "react";
import { createApiClient } from "../../lib/operations-api";

const api = createApiClient({ baseUrl: "http://operations.invalid" });
const labels: Record<string, string> = {
  BOOKING_DISABLED: "Live booking is switched off",
  REGIONAL_POLICY_REQUIRED: "Approve the regional fare and safety policy",
  PIN_KEY_REQUIRED: "Configure trip PIN encryption",
  ROUTING_REQUIRED: "Connect road routing",
  PRIVATE_CALLING_REQUIRED: "Connect private calling",
};
type Readiness = {
  region: string;
  bookingAvailable: boolean;
  availabilityMode: "LIVE" | "LOCAL" | "CLOSED";
  addressSearchAvailable: boolean;
  blockers: string[];
};

export default function LaunchStatus() {
  const [readiness, setReadiness] = useState<Readiness | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const result = await api.get<Readiness>("/v1/drive/readiness", { signal, cache: "no-store" });
      if (!signal?.aborted) {
        setReadiness(result);
        setError("");
      }
    } catch (cause) {
      if (!signal?.aborted) {
        setReadiness(null);
        setError(cause instanceof Error ? cause.message : "Could not check booking status.");
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  return (
    <section className="ops-v31-panel" aria-label="Regional booking status">
      <div className="ops-v31-section-head">
        <div>
          <span className="ops-v31-kicker">REGIONAL AVAILABILITY</span>
          <h2>{readiness ? `Ride booking ${readiness.bookingAvailable ? "open" : "closed"} · ${readiness.region}` : "Ride booking status"}</h2>
        </div>
        <button type="button" onClick={() => void load()}>Refresh status</button>
      </div>
      {error ? <p role="alert">{error}</p> : !readiness ? <p role="status">Checking regional setup…</p> : (
        <>
          {readiness.availabilityMode === "LOCAL" && <p>Approved drivers can go online and appear on the local rider map.</p>}
          {readiness.blockers.length > 0 && <ul>{readiness.blockers.map(blocker => <li key={blocker}>{labels[blocker] ?? blocker}</li>)}</ul>}
          {!readiness.addressSearchAvailable && <p>Address search is unavailable. Riders can select locations on the map.</p>}
          <div className="ops-v11-row-links">
            <a href="/drive/verification">Driver applications</a>
            <a href="/drive-review">Regional policies</a>
          </div>
        </>
      )}
    </section>
  );
}
