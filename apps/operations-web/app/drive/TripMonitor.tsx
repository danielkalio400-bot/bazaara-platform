"use client";

import { useEffect, useState } from "react";
import { createApiClient } from "../../lib/operations-api";

const api = createApiClient({ baseUrl: "http://operations.invalid" });
type Monitor = {
  driverUserId: string | null;
  pickup: { label: string } | null;
  dropoff: { label: string } | null;
  arrivedAt: string | null;
  pickupVerifiedAt: string | null;
  dropoffVerifiedAt: string | null;
  settledAt: string | null;
  fareCapture?: { captureTiming: string; firstCapturedAt: string | null; capturedAt: string | null } | null;
  events: { id: string; type: string; createdAt: string }[];
  offers?: { id: string; driverUserId: string; status: string; createdAt: string; expiresAt: string; respondedAt: string | null }[];
  location: {
    currentLatitude: number | null;
    currentLongitude: number | null;
    locationAccuracyMeters: number | null;
    lastLocationAt: string | null;
  } | null;
};
type Snapshot = {
  rides: { ride: { status: string; fareFundingStatus: string } }[];
  monitor: Monitor | null;
};

const time = (value: string | null) => value ? new Date(value).toLocaleString("en-NG") : "—";
const label = (value: string) => value.toLowerCase().replaceAll("_", " ");

export default function TripMonitor({ rideId }: { rideId: string }) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    let running = false;
    async function refresh() {
      if (running || controller.signal.aborted || document.visibilityState !== "visible") return;
      running = true;
      try {
        const data = await api.get<Snapshot>("/v1/admin/drive/rides", {
          query: { rideId }, cache: "no-store", maxRetries: 0, signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setSnapshot(data);
        setError("");
      } catch (cause) {
        if (controller.signal.aborted) return;
        setSnapshot(null);
        setError(cause instanceof Error ? cause.message : "Could not load trip details.");
      } finally {
        running = false;
      }
    }
    void refresh();
    const timer = window.setInterval(() => void refresh(), 15_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [rideId]);

  if (error) return <p className="ops-v31-alert" role="alert">{error}</p>;
  if (!snapshot) return <p role="status">Loading trip details…</p>;
  const { monitor } = snapshot;
  const ride = snapshot.rides[0]?.ride;
  if (!monitor || !ride) return <p>No trip found for this reference.</p>;

  const { location } = monitor;
  return (
    <section className="ops-v31-panel" aria-label="Trip details">
      <h3>Trip timeline</h3>
      <p>{label(ride.status)} · Fare {label(ride.fareFundingStatus)}</p>
      {monitor.fareCapture?.captureTiming === "DRIVER_ACCEPTANCE" && (
        <dl>
          <div><dt>Driver acceptance capture</dt><dd>{time(monitor.fareCapture.firstCapturedAt)}</dd></div>
          <div><dt>Pickup PIN capture</dt><dd>{time(monitor.fareCapture.capturedAt)}</dd></div>
        </dl>
      )}
      <dl>
        <dt>Assigned driver</dt><dd>{monitor.driverUserId ?? "Waiting for assignment"}</dd>
        <dt>Pickup</dt><dd>{monitor.pickup?.label ?? "—"}</dd>
        <dt>Destination</dt><dd>{monitor.dropoff?.label ?? "—"}</dd>
        <dt>Last driver location</dt>
        <dd>{location?.currentLatitude != null && location.currentLongitude != null
          ? `${location.currentLatitude.toFixed(5)}, ${location.currentLongitude.toFixed(5)} · ${time(location.lastLocationAt)}`
          : "No location reported for this trip"}</dd>
        <dt>Arrived</dt><dd>{time(monitor.arrivedAt)}</dd>
        <dt>Pickup PIN verified</dt><dd>{time(monitor.pickupVerifiedAt)}</dd>
        <dt>Drop-off PIN verified</dt><dd>{time(monitor.dropoffVerifiedAt)}</dd>
        <dt>Settled</dt><dd>{time(monitor.settledAt)}</dd>
      </dl>
      <details>
        <summary>Dispatch offers</summary>
        {monitor.offers?.length ? <ul>{monitor.offers.map(offer => (
          <li key={offer.id}>{label(offer.status)} · Driver {offer.driverUserId} · Sent {time(offer.createdAt)}
            {offer.respondedAt ? ` · Response ${time(offer.respondedAt)}` : ` · Deadline ${time(offer.expiresAt)}`}</li>
        ))}</ul> : <p>{monitor.offers ? "No offers recorded for this trip." : "Dispatch history is unavailable."}</p>}
      </details>
      {monitor.events.length > 0 && <ol>{monitor.events.map(event => (
        <li key={event.id}><time dateTime={event.createdAt}>{time(event.createdAt)}</time> · {label(event.type)}</li>
      ))}</ol>}
    </section>
  );
}
