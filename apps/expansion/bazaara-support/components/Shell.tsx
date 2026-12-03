"use client";
import { useEffect, useState, type ReactNode } from "react";
import type { ScreenState } from "../contracts/interfaces";
const descriptions: Record<Exclude<ScreenState, "ready">, [string, string]> = {
  configuration: ["Connectors are not configured", "This planning shell has no production BazID or product API. Open the local demo to explore synthetic records."],
  loading: ["Loading preview", "A simulated loading state. No request is sent to a provider."],
  empty: ["Nothing to show yet", "Your workspace is empty in this preview. Return to the local demo to explore the proposed workflow."],
  error: ["The preview could not load", "This simulated error keeps private data out of diagnostic messages. You can retry the local demo."],
  offline: ["You are offline", "Connected product operations would be unavailable. No private records or device secrets are cached by this shell."],
  unauthorized: ["Authorization required", "A scoped BazID session would be required for private product records. Login is not connected in this scaffold."],
  "rate-limited": ["Please try again later", "The service would ask you to wait before retrying. This local preview sends no requests."],
};
export default function Shell({ product, ecosystem, headline, description, gates, children }: {
  product: string; ecosystem: number; headline: string; description: string; gates: string[]; children: ReactNode;
}) {
  const [state, setState] = useState<ScreenState>("configuration");
  useEffect(() => {
    const offline = () => setState("offline");
    const online = () => setState("configuration");
    if (!navigator.onLine) offline();
    window.addEventListener("offline", offline);
    window.addEventListener("online", online);
    return () => { window.removeEventListener("offline", offline); window.removeEventListener("online", online); };
  }, []);
  return <>
    <a className="skip" href="#workspace">Skip to workspace</a>
    <div className="staging-banner">PLANNING / STAGING ONLY <span>Local synthetic data · Providers disabled</span></div>
    <header><a className="brand" href="#overview"><span className="brand-mark" aria-hidden="true">B</span><span>BAZAARA <strong>{product}</strong></span></a><span className="ecosystem">Ecosystem {ecosystem}</span></header>
    <div className="layout"><aside><span className="eyebrow">YOUR WORKSPACE</span><nav aria-label="Workspace sections"><a href="#overview">Overview</a><a href="#workspace">Local demo</a><a href="#release-gates">Release requirements</a></nav><div className="sidebar-note"><span className="status-dot"/> Integration pending<p>Product ownership stays separate. BazID owns identity and consent.</p></div></aside>
    <main><section className="hero" id="overview"><span className="eyebrow">BAZAARA {product.toUpperCase()} / PROPOSED</span><h1>{headline}</h1><p>{description}</p><div className="hero-meta"><span>Independent frontend shell</span><span>No production services</span></div></section>
    <section className="workspace card" id="workspace" aria-labelledby="workspace-title"><div className="section-heading"><div><span className="eyebrow">EXPLORE THE WORKFLOW</span><h2 id="workspace-title">Local workspace</h2></div><label className="state-label">Preview state<select value={state} onChange={e => setState(e.target.value as ScreenState)}><option value="configuration">Unconfigured</option><option value="ready">Local demo</option><option value="loading">Loading</option><option value="empty">Empty</option><option value="error">Error</option><option value="offline">Offline</option><option value="unauthorized">Unauthorized</option><option value="rate-limited">Rate limited</option></select></label></div>
    {state === "ready" ? <><p className="demo-notice">Memory-only demo. Refreshing clears changes. No real identity, payment, document signing, video delivery or one-time codes.</p>{children}</> : <div className="state-panel" role="status" aria-live="polite" aria-busy={state === "loading"}><span className="state-symbol" aria-hidden="true">{state === "loading" ? "…" : "○"}</span><h3>{descriptions[state][0]}</h3><p>{descriptions[state][1]}</p><button onClick={() => setState("ready")}>{state === "configuration" ? "Open local demo" : "Return to local demo"}</button></div>}
    </section><section className="release-grid" id="release-gates" aria-labelledby="release-title"><div><span className="eyebrow">BEFORE ANY PUBLIC RELEASE</span><h2 id="release-title">Evidence still required</h2><p>These requirements are gates for future implementation. The local demo does not satisfy them.</p></div><ul>{gates.map(g => <li key={g}><span aria-hidden="true">↗</span>{g}</li>)}</ul></section><footer>2026 expansion planning · Existing Bazaara applications are preserved · TFM is a separate Unity game</footer></main></div>
  </>;
}
