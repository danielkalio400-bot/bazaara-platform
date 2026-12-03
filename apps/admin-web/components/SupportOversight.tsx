"use client";

import { useResource } from "../../../packages/management-console/src/client";
import { SupportChannels } from "./SupportChannels";

type SupportMetrics = {
  open: number; unassigned: number; escalated: number; urgent: number;
  feedback: { count: number; mean: number | null };
};
type LillyStatus = { state: string; activationRequested: boolean; checks: {
  provider: string; knowledge: string; evaluation: string; outboundEmail: string;
}};

export function SupportOversight() {
  const support = useResource<SupportMetrics>("support-overview");
  const lilly = useResource<LillyStatus>("lilly-status");
  const data = support.data;
  return <section className="panel admin-support-oversight">
    <h2>Support oversight</h2>
    {support.loading && <p role="status">Loading support queues…</p>}
    {support.error && <p role="alert">{support.error} <button type="button" onClick={support.refresh}>Retry</button></p>}
    {data && <div className="admin-support-metrics">
      <article><span>Open cases</span><strong>{data.open.toLocaleString("en-NG")}</strong></article>
      <article><span>Unassigned</span><strong>{data.unassigned.toLocaleString("en-NG")}</strong></article>
      <article><span>Escalated</span><strong>{data.escalated.toLocaleString("en-NG")}</strong></article>
      <article><span>Urgent</span><strong>{data.urgent.toLocaleString("en-NG")}</strong></article>
      <article><span>Customer rating</span><strong>{data.feedback.mean === null ? "—" : data.feedback.mean.toFixed(1) + " / 5"}</strong>
        <small>{data.feedback.count} ratings</small></article>
    </div>}
    <h3>Lilly AI readiness</h3>
    {lilly.loading && <p role="status">Checking Lilly status…</p>}
    {lilly.error && <p role="alert">{lilly.error}</p>}
    {lilly.data && <dl className="admin-support-checks">
      <dt>Customer chat</dt><dd>Unavailable</dd>
      <dt>AI provider</dt><dd>{lilly.data.checks.provider.replaceAll("_", " ").toLowerCase()}</dd>
      <dt>Knowledge indexing</dt><dd>{lilly.data.checks.knowledge.replaceAll("_", " ").toLowerCase()}</dd>
      <dt>Evaluation</dt><dd>{lilly.data.checks.evaluation.toLowerCase()}</dd>
      <dt>Outbound email adapter</dt><dd>{lilly.data.checks.outboundEmail.replaceAll("_", " ").toLowerCase()}</dd>
    </dl>}
    <SupportChannels/>
  </section>;
}
