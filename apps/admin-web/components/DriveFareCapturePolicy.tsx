"use client";

import { useRef, useState, type FormEvent } from "react";
import { consoleRequest, useResource } from "../../../packages/management-console/src/client";

type Timing = "BOOKING" | "DRIVER_ACCEPTANCE";
type Policy = {
  id: string;
  status: string;
  proposedByUserId: string;
  effectiveFrom: string;
  config: Record<string, unknown> & { fareCaptureTiming?: Timing; riderNoShowChargeBps?: number };
};
type Response = { liveEnabled: boolean; current: Policy | null; pending: Policy[]; viewerId: string };

const endpoint = "admin/drive/policies";
const timingLabel = (timing?: Timing) => timing === "DRIVER_ACCEPTANCE" ? "Driver acceptance and pickup PIN" : "Booking and pickup PIN";

export function DriveFareCapturePolicy() {
  const resource = useResource<Response>(endpoint);
  const command = useRef<{ path: string; body: string; key: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const data = resource.data;
  const current = data?.current;

  async function write(path: string, value: object, message: string) {
    const body = JSON.stringify(value);
    if (command.current?.path !== path || command.current.body !== body) {
      command.current = { path, body, key: crypto.randomUUID() };
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await consoleRequest(path, { method: "POST", body, headers: { "Idempotency-Key": command.current.key } });
      command.current = null;
      setNotice(message);
      resource.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The change could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  function propose(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!current) return;
    const fields = new FormData(event.currentTarget);
    const fareCaptureTiming = fields.get("timing");
    const requested = new Date(String(fields.get("effectiveFrom")));
    if (!Number.isFinite(+requested) || +requested < Date.now()) {
      setError("Choose a future effective time.");
      return;
    }
    const noShow = fields.get("riderNoShow");
    void write(endpoint, {
      config: { ...current.config, fareCaptureTiming, riderNoShowChargeBps: noShow === "" ? undefined : Number(noShow) },
      basedOnPolicyId: current.id,
      effectiveFrom: requested.toISOString(),
    }, "Proposed for independent approval.");
  }

  return <section aria-label="Drive fare capture">
    <h3>Drive fare capture</h3>
    {resource.loading && <p role="status">Loading Drive policy…</p>}
    {resource.error && <p role="alert">{resource.error}</p>}
    {data && <>
      <p>{current ? timingLabel(current.config.fareCaptureTiming) : "Awaiting a regional Drive policy"} · {data.liveEnabled ? "Live bookings enabled" : "Live bookings closed"}</p>
      {current && <form className="admin-service-rate-form" key={current.id} onSubmit={propose}>
        <label>Capture timing<select name="timing" defaultValue={current.config.fareCaptureTiming ?? "BOOKING"}>
          <option value="BOOKING">Booking and pickup PIN</option>
          <option value="DRIVER_ACCEPTANCE">Driver acceptance and pickup PIN</option>
        </select></label>
        <label>Rider no-show charge<select name="riderNoShow" defaultValue={current.config.riderNoShowChargeBps ?? ""}>
          <option value="">Use the capture policy’s default</option>
          <option value="0">0%</option>
          <option value="2000">20%</option>
          <option value="3000">30%</option>
        </select></label>
        <label>Effective time (your local time)<input name="effectiveFrom" type="datetime-local" required /></label>
        <button type="submit" disabled={busy}>Send for review</button>
      </form>}
      {data.pending.length > 0 && <ul aria-label="Drive policy proposals">
        {data.pending.map(item => <li key={item.id}>
          {timingLabel(item.config.fareCaptureTiming)} · Rider no-show {item.config.riderNoShowChargeBps === undefined ? "policy default" : item.config.riderNoShowChargeBps / 100 + "%"} · {new Date(item.effectiveFrom).toLocaleString()} · {item.status === "APPROVED" ? "Scheduled" : "Awaiting review"}
          {item.status === "PENDING" && item.proposedByUserId !== data.viewerId &&
            <button type="button" disabled={busy} onClick={() => void write(endpoint + "/" + item.id + "/approve", {}, "Drive policy approved.")}>Approve policy</button>}
        </li>)}
      </ul>}
    </>}
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
