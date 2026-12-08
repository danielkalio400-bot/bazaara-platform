"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ApiError, createApiClient } from "@bazaara/api-client";

const api = createApiClient({
  baseUrl: process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000",
  credentials: "include",
});

export function get<T>(path: string) {
  return api.request<T>(path, { method: "GET", cache: "no-store", maxRetries: 0 });
}

export function write<T>(path: string, body: unknown, method: "POST" | "PATCH" = "POST") {
  return api.request<T>(path, { method, body, maxRetries: 0 });
}

export function useRecord<T>(path: string) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ path: string; attempt: number; data?: T; error?: Error }>();
  useEffect(() => {
    if (!path) return;
    let active = true;
    void get<T>(path).then(
      data => { if (active) setResult({ path, attempt, data }); },
      cause => { if (active) setResult({ path, attempt, error: cause instanceof Error ? cause : new Error("Unable to reach Bazaara.") }); },
    );
    return () => { active = false; };
  }, [path, attempt]);
  const refresh = useCallback(() => setAttempt(value => value + 1), []);
  return { ...(result?.path === path && result.attempt === attempt ? result : {}), refresh };
}

export function LoadState({ error, retry }: { error?: Error; retry: () => void }) {
  if (error instanceof ApiError && error.status === 401) return <SignIn />;
  if (error) return <section className="panel" role="alert"><p>{error.message}</p><button onClick={retry}>Try again</button></section>;
  return <div className="skeleton panel" role="status" aria-label="Loading" />;
}

function SignIn() {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const bazid = process.env.NEXT_PUBLIC_BAZID_BASE_URL ?? "http://localhost:3004";
    const target = new URL("/bazid/sign-in", bazid);
    target.searchParams.set("returnTo", window.location.href);
    setUrl(target.toString());
  }, []);
  return <section className="panel"><h2>Sign in to continue</h2>{url && <a className="button" href={url}>Continue with BazID</a>}</section>;
}

export function money(minor: number, currency: string) {
  return new Intl.NumberFormat("en-NG", { style: "currency", currency }).format(minor / 100);
}

export function label(value: string) {
  return value.toLowerCase().replaceAll("_", " ").replace(/^./, initial => initial.toUpperCase());
}

export function date(value: string) {
  return new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" }).format(new Date(value));
}

type Ticket = { id: string; subject: string; status: string; messages?: { id: string; body: string; createdAt: string; kind: string }[] };
function CaseMessages({ path, ticket, refresh }: { path: string; ticket: Ticket; refresh: () => void }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return <>
    {(ticket.messages ?? []).map(message => <div className="receipt" key={message.id}>
      <small>{label(message.kind)} · {date(message.createdAt)}</small><p>{message.body}</p>
    </div>)}
    {ticket.status !== "CLOSED" && <form className="form receipt" onSubmit={async event => {
      event.preventDefault();
      const form = event.currentTarget;
      setBusy(true);
      setError("");
      try {
        await write(`${path}/${encodeURIComponent(ticket.id)}/messages`, { body: new FormData(form).get("body") });
        form.reset();
        refresh();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Unable to send a reply.");
      } finally { setBusy(false); }
    }}>
      <label>Reply<textarea name="body" required maxLength={4000} /></label>
      <button disabled={busy}>{busy ? "Sending…" : "Send reply"}</button>
      {error && <p role="alert">{error}</p>}
    </form>}
  </>;
}
export function Support({ path, channel, ledgerTransactionId }: { path: string; channel: string; ledgerTransactionId?: string }) {
  const records = useRecord<{ cases: Ticket[] }>(path);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState("");
  if (!records.data) return <LoadState error={records.error} retry={records.refresh} />;
  return <>
    <form className="panel form" onSubmit={async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const fields = Object.fromEntries(new FormData(form));
      setBusy(true);
      setError("");
      setCreated("");
      try {
        const result = await write<{ case: Ticket }>(path, { ...fields, channel, ledgerTransactionId });
        form.reset();
        setCreated(result.case.id);
        records.refresh();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Unable to submit your case.");
      } finally { setBusy(false); }
    }}>
      <h2>Open a support case</h2>
      <label>Category<select name="category"><option value={channel === "WALLET" ? "PAYMENT" : "BUSINESS"}>{channel === "WALLET" ? "Payment" : "Business"}</option><option value="ACCOUNT">Account</option><option value="OTHER">Other</option></select></label>
      <label>Subject<input name="subject" required minLength={3} maxLength={160} /></label>
      <label>Description<textarea name="description" required minLength={3} maxLength={4000} /></label>
      <button disabled={busy}>{busy ? "Submitting…" : "Submit case"}</button>
      {error && <p role="alert">{error}</p>}
      {created && <p role="status">Case submitted. Reference {created}</p>}
    </form>
    <h2>Your cases</h2>
    {records.data ? <div className="panel">{records.data.cases.map(ticket => <details key={ticket.id}><summary>{ticket.subject} <small>{label(ticket.status)}</small></summary><p>Reference {ticket.id}</p><CaseMessages path={path} ticket={ticket} refresh={records.refresh} /></details>)}{!records.data.cases.length && <p>No cases recorded.</p>}</div> : <LoadState error={records.error} retry={records.refresh} />}
  </>;
}

export function Tile({ title, children }: { title: string; children: ReactNode }) {
  return <article className="panel tile"><span>{title}</span><strong>{children}</strong></article>;
}
