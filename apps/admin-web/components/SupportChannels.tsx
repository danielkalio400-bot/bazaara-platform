"use client";

import { useState, type FormEvent } from "react";
import { supportApps } from "../../../packages/contracts/src/support";
import { consoleRequest, useResource } from "../../../packages/management-console/src/client";

type EmailStatus = {mode:string;review:number;deliveries:Array<{emailOutcome:string|null;status:string;_count:{_all:number}}>;
  configured:{sending:boolean;receiving:boolean}};
type Evaluation = {passed:boolean;result:{assistant:string;classification:string;confidence:string;handoff:boolean;
  articles:Array<{id:string;title:string;version:number;text:string}>}};

export function SupportChannels() {
  const email = useResource<EmailStatus>("support-email");
  const [evaluation,setEvaluation] = useState<Evaluation|null>(null);
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  async function evaluate(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const payload = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true); setError(""); setEvaluation(null);
    try { setEvaluation(await consoleRequest<Evaluation>("lilly-evaluate",{method:"POST",body:JSON.stringify(payload)})); }
    catch (problem) { setError(problem instanceof Error?problem.message:"The evaluation could not run."); }
    finally { setBusy(false); }
  }
  return <div className="admin-support-oversight">
    <h3>Support email</h3>
    {email.loading && <p role="status">Loading delivery counts…</p>}
    {email.error && <p role="alert">{email.error}</p>}
    {email.data && <dl className="admin-support-checks">
      <dt>Adapter</dt><dd>{email.data.mode}</dd>
      <dt>Resend sending setup</dt><dd>{email.data.configured.sending?"Configured":"Pending"}</dd>
      <dt>Resend receiving setup</dt><dd>{email.data.configured.receiving?"Configured":"Pending"}</dd>
      <dt>Incoming messages for review</dt><dd>{email.data.review}</dd>
      {email.data.deliveries.map(group=><div key={group.status+group.emailOutcome} style={{display:"contents"}}>
        <dt>{group.emailOutcome ?? group.status}</dt><dd>{group._count._all}</dd>
      </div>)}
    </dl>}
    <details>
      <summary>Lilly staff evaluation</summary>
      <p>Use fictional scenarios to test routing and approved article retrieval. Available in staging preview mode.</p>
      <form className="admin-record-form" onSubmit={evaluate}>
        <label>Application <select name="app">{Object.entries(supportApps).map(([key,[,label]])=><option key={key} value={key}>{label}</option>)}</select></label>
        <label>Language <select name="language"><option value="en">English</option><option value="pcm">Nigerian Pidgin</option></select></label>
        <label>Expected routing <select name="expected"><option value="KNOWLEDGE">Approved knowledge</option>
          <option value="REVIEW">Human review</option><option value="SENSITIVE">Sensitive</option></select></label>
        <label>Sample question <textarea name="text" minLength={3} maxLength={500} required/></label>
        <button type="submit" disabled={busy}>{busy?"Evaluating…":"Evaluate routing"}</button>
      </form>
      {error && <p role="alert">{error}</p>}
      {evaluation && <section role="status">
        <p>{evaluation.passed?"Passed":"Review needed"} · {evaluation.result.classification} · {evaluation.result.confidence}</p>
        <p>{evaluation.result.assistant}</p>
        {evaluation.result.articles.map(article=><article key={article.id}><strong>{article.title} · v{article.version}</strong><p>{article.text}</p></article>)}
      </section>}
    </details>
  </div>;
}
