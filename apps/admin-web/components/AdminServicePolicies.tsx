"use client";

import { useRef, useState, type FormEvent } from "react";
import { consoleRequest, useResource } from "../../../packages/management-console/src/client";
import { DriveFareCapturePolicy } from "./DriveFareCapturePolicy";
import { supportApps } from "../../../packages/contracts/src/support";

const services = ["grocery", "shopping", "marketplace", "food", "drive", "drive-driver", "logistics"] as const;
type Service = typeof services[number];
type Policy = {
  lines: { label: string; bps: number }[];
  fee: { label: string; bps: number; min: number; max: number } | null;
  grocery: {
    serviceFeeBps: number; serviceFeeMinBps: number; serviceFeeMaxBps: number;
    expressRateBps: number; expressMinimumMinor: number; expressMaximumMinor: number;
  } | null;
  reviews: { id: string; title: string; status: string }[];
};
type FoodPolicy = {
  id: string; scope: string; restaurantName: string | null; merchantCommissionBps: number;
  effectiveFrom: string; effectiveTo: string | null; active: boolean;
};

const percent = (bps: number) => `${bps / 100}%`;
const naira = new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 });

function ServicePolicy({ service }: { service: Service }) {
  const path = `admin/service-policies/${service}`;
  const policy = useResource<Policy>(path);
  const food = useResource<{ policies: FoodPolicy[] }>(service === "food" ? "admin/food/commission-policies" : null);
  const pending = useRef<{ key: string; body: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string } | null>(null);
  const grocery = policy.data?.grocery;
  const fee = policy.data?.fee;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const body = JSON.stringify({
      ...(fee ? {} : { subject: String(fields.get("subject")).trim() }),
      proposedBps: Math.round(Number(fields.get("rate")) * 100),
      reason: String(fields.get("reason")).trim(),
    });
    if (pending.current?.body !== body) pending.current = { key: crypto.randomUUID(), body };
    setBusy(true);
    setFeedback(null);
    try {
      await consoleRequest(`${path}/requests`, {
        method: "POST", body, headers: { "Idempotency-Key": pending.current.key },
      });
      pending.current = null;
      form.reset();
      setFeedback({ error: false, text: "Submitted to Review Centre." });
      policy.refresh();
    } catch (cause) {
      setFeedback({ error: true, text: cause instanceof Error ? cause.message : "Could not submit the rate proposal." });
    } finally { setBusy(false); }
  }

  return <>
    {policy.loading && <p role="status">Loading rates…</p>}
    {policy.error && <p role="alert">{policy.error} <button onClick={policy.refresh}>Retry</button></p>}
    {policy.data && <>
      {policy.data.lines.length > 0 ? <dl className="admin-service-rates">
        {policy.data.lines.map(line => <div key={line.label}><dt>{line.label}</dt><dd>{percent(line.bps)}</dd></div>)}
        {grocery && <>
          <div><dt>Allowed service fee</dt><dd>{percent(grocery.serviceFeeMinBps)}–{percent(grocery.serviceFeeMaxBps)}</dd></div>
          <div><dt>Express delivery</dt><dd>{percent(grocery.expressRateBps)} of merchandise subtotal</dd></div>
          <div><dt>Express charge range</dt><dd>{naira.format(grocery.expressMinimumMinor / 100)}–{naira.format(grocery.expressMaximumMinor / 100)}</dd></div>
        </>}
      </dl> : <p>{service === "grocery" ? "Grocery fee changes are available for Nigeria." : "No standard rate is available here."}</p>}
      {service === "food" && <div>
        <h3>Restaurant commission policies</h3>
        {food.loading && <p role="status">Loading restaurant policies…</p>}
        {food.error && <p role="alert">{food.error}</p>}
        {food.data?.policies.length === 0 && <p>The regional default currently applies.</p>}
        {food.data?.policies.slice(0,10).map(item => <p key={item.id}>
          {item.scope === "GLOBAL" ? "Global Food" : item.restaurantName ?? "Restaurant"} · {percent(item.merchantCommissionBps)} · {item.active ? "Active" : "Inactive"} · {new Date(item.effectiveFrom).toLocaleDateString("en-NG")}{item.effectiveTo ? ` to ${new Date(item.effectiveTo).toLocaleDateString("en-NG")}` : ""}
        </p>)}
        <a href="#food-commission-reviews">Manage restaurant commission approvals</a>
      </div>}
      {(service !== "grocery" || grocery) && <>
        <p>{fee ? "A second Admin employee must approve this fee before it applies to new checkouts or quotes." : "Submit the rate for review. Approval records the decision. Live pricing uses each service’s existing settings."}</p>
        <form className="admin-service-rate-form" onSubmit={submit}>
          {!fee && <label>Rate or fee<input name="subject" required minLength={4} maxLength={100}/></label>}
          <label>{fee ? `${fee.label} (%)` : "Proposed rate (%)"}
            <input name="rate" type="number" required min={(fee?.min ?? 0) / 100}
              max={(fee?.max ?? 10_000) / 100} step=".01"
              defaultValue={fee ? fee.bps / 100 : undefined}/>
          </label>
          <label>Reason<textarea name="reason" rows={2} required minLength={12} maxLength={650}/></label>
          <button type="submit" disabled={busy}>{busy ? "Submitting…" : "Send for review"}</button>
        </form>
      </>}
      {policy.data.reviews.length > 0 && <ul aria-label="Recent rate proposals">
        {policy.data.reviews.map(review => <li key={review.id}>{review.title} · {review.status === "RECORDED" ? "Applied" : review.status.replaceAll("_", " ").toLowerCase()}</li>)}
      </ul>}
    </>}
    {feedback && <p role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
  </>;
}

export function AdminServicePolicies() {
  const [service, setService] = useState<Service>("grocery");
  return <section className="panel admin-service-policies">
    <h2>Service commissions &amp; fees</h2>
    <label>Service <select value={service} onChange={event => setService(event.target.value as Service)}>
      {services.map(id => <option key={id} value={id}>{supportApps[id][1]}</option>)}
    </select></label>
    <ServicePolicy key={service} service={service}/>
    {service === "drive" && <DriveFareCapturePolicy />}
    <a href="/approvals">Open Review Centre</a>
  </section>;
}
