"use client";
import Link from "next/link";
import { FormEvent, Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { safeBazIdReturnTo } from "../../../lib/return-destination";
/* BAZAARA_PLATFORM_SYNC_EFFECTS_V1 */
import {useSyncEffect,useSyncGuard} from "../../../../../packages/platform-sync/src/react";

const STEPS = ["Your name", "Private profile", "Your identity", "Your password", "Review & create"];
function RegisterContent() {
const __bzEffectGuard0=useSyncGuard();

  const search = useSearchParams();
  const [step, setStep] = useState(0);
  const [details, setDetails] = useState({ firstName: "", lastName: "", displayName: "", birthDate: "", region: "", email: "", handle: "", password: "", confirm: "" });
  const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  const [availability, setAvailability] = useState("");
  const update = (key: keyof typeof details, value: string) => setDetails((current) => ({ ...current, [key]: value }));
  useSyncEffect(() => {
const __bzEffectCurrent0=__bzEffectGuard0();

    ((value:Parameters<typeof setAvailability>[0])=>__bzEffectCurrent0()?setAvailability(value):undefined)(""); if (!details.handle.trim()) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void fetch(`/api/native-bazid/handles?handle=${encodeURIComponent(details.handle)}`, { signal: controller.signal, cache: "no-store" }).then(async (response) => {
        const body = await response.json(); if (!controller.signal.aborted) ((value:Parameters<typeof setAvailability>[0])=>__bzEffectCurrent0()?setAvailability(value):undefined)(response.ok ? body.available ? "This handle is available." : body.message ?? "This handle is unavailable." : "Availability could not be checked. Try again later.");
      }).catch(() => { if (!controller.signal.aborted) ((value:Parameters<typeof setAvailability>[0])=>__bzEffectCurrent0()?setAvailability(value):undefined)("Availability could not be checked. Try again later."); });
    }, 500);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [details.handle],["account","access"],{...({}),onAccessLost:()=>{__bzEffectGuard0();setError('Your access changed. Sign in again or contact an authorized administrator.');setAvailability("");}});
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    if (step === 2 && details.handle.trim() && !/^[a-z][a-z0-9._]{2,29}$/i.test(details.handle.trim().replace(/^@/, ""))) {
      setError("Use a public handle like @daniel or leave it blank. Enter your email in the email field.");
      return;
    }
    if (step === 3 && details.password !== details.confirm) { setError("Both password fields must match."); return; }
    if (step < 4) { setStep(step + 1); return; }
    setBusy(true);
    try {
      const response = await fetch("/api/native-bazid/register", { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: details.email.trim(), password: details.password, firstName: details.firstName.trim(), ...(details.lastName.trim() ? { lastName: details.lastName.trim() } : {}), ...(details.displayName.trim() ? { displayName: details.displayName.trim() } : {}), ...(details.birthDate ? { birthDate: details.birthDate } : {}), ...(details.region ? { region: details.region.toUpperCase() } : {}), ...(details.handle.trim() ? { handle: details.handle.trim() } : {}) }) });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.message ?? body?.error?.message ?? "Account creation could not be completed.");
      const returnTo = safeBazIdReturnTo(search.get("returnTo"), search.get("from"));
      window.location.href = returnTo === "/" ? "/account/security?setup=1" : returnTo;
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Account creation could not be completed."); }
    finally { setBusy(false); }
  }
  return <div className="shell"><header className="topbar"><div className="topbar-inner"><Link className="brand" href="/">BAZAARA<span className="brand-dot">.</span></Link><span className="muted">BazID</span></div></header>
    <main className="main bazid-cloud-main"><aside className="bazid-cloud-intro" aria-label="BazID registration overview"><span className="bazid-cloud-mark">B</span><p className="eyebrow">New BazID</p><h1>Create one account for every Bazaara app.</h1><p>Start with a private profile, then add stronger security such as passkeys, authenticator codes and recovery codes after account creation.</p><div className="bazid-cloud-trust"><span>Private profile</span><span>Recovery ready</span><span>App access control</span></div></aside><section className="auth-wrap panel bazid-cloud-card" data-bazid-release="bazid-v16">
      <div className="bazid-cloud-card-head"><span className="bazid-cloud-avatar">B</span><div><div className="eyebrow">One account. Every Bazaara experience.</div><h1>Create your BazID</h1></div></div>
      <p className="bazid-v16-steps" role="status">Step {step + 1} of {STEPS.length} · {STEPS[step]}</p>
      <form onSubmit={submit} className="form-stack">
        {error ? <div className="form-error" role="alert">{error} <button type="button" className="bazid-v16-back" onClick={() => setStep(2)}>Review account details</button></div> : null}
        {step === 0 ? <>
          <label className="bazid-v16-field">First name<input autoComplete="given-name" required maxLength={80} value={details.firstName} onChange={(event) => update("firstName", event.target.value)} /></label>
          <label className="bazid-v16-field">Last name (optional)<input autoComplete="family-name" maxLength={80} value={details.lastName} onChange={(event) => update("lastName", event.target.value)} /></label>
          <label className="bazid-v16-field">Public display name (optional)<input autoComplete="nickname" maxLength={100} value={details.displayName} onChange={(event) => update("displayName", event.target.value)} /><small>Your account name remains private. Choose a separate name to share with apps.</small></label>
        </> : null}
        {step === 1 ? <>
          <label className="bazid-v16-field">Birthday (optional)<input type="date" autoComplete="bday" min="1900-01-01" max={new Date().toISOString().slice(0,10)} value={details.birthDate} onChange={(event) => update("birthDate", event.target.value)} /><small>Your birthday is private and is not included in app sign-in tokens.</small></label>
          <label className="bazid-v16-field">Country or region (optional)<select autoComplete="country" value={details.region} onChange={(event) => update("region", event.target.value)}><option value="">Choose later</option>{[["NG","Nigeria"],["US","United States"],["GB","United Kingdom"],["GH","Ghana"],["KE","Kenya"],["ZA","South Africa"],["CA","Canada"],["DE","Germany"],["FR","France"],["IN","India"],["AE","United Arab Emirates"],["AU","Australia"]].map(([code,name]) => <option key={code} value={code}>{name}</option>)}</select></label>
        </> : null}
        {step === 2 ? <>
          <label className="bazid-v16-field">Use your existing email<input type="email" autoComplete="email" required maxLength={320} value={details.email} onChange={(event) => update("email", event.target.value)} /></label>
          <label className="bazid-v16-field">Public BazID handle (optional)<input type="text" autoComplete="username" maxLength={31} placeholder="@yourname" value={details.handle} onChange={(event) => update("handle", event.target.value)} /><small aria-live="polite">{availability || "Handles can contain 3–30 letters, digits, dots or underscores."}</small></label>
          <p className="muted">Creating a BazID does not create a BMail mailbox or verify your email. After registration, open Account to verify your primary email when the service is available. BMail provisioning remains unavailable.</p>
        </> : null}
        {step === 3 ? <>
          <label className="bazid-v16-field">Create a password<input type="password" autoComplete="new-password" minLength={12} maxLength={256} required value={details.password} onChange={(event) => update("password", event.target.value)} /><small>Use a unique passphrase with 12–256 characters. Spaces are welcome. Avoid your name, identifier, repeated patterns and common passwords.</small></label>
          <label className="bazid-v16-field">Confirm password<input type="password" autoComplete="new-password" minLength={12} maxLength={256} required value={details.confirm} onChange={(event) => update("confirm", event.target.value)} /></label>
        </> : null}
        {step === 4 ? <>
          <p>Your login email: <strong>{details.email}</strong>{details.handle ? <><br />Public handle: <strong>@{details.handle.replace(/^@/, "")}</strong></> : null}</p>
          <p className="muted">After creation, save one-time recovery codes in your Security Center. Email/SMS recovery, passkeys, two-step verification and trusted-device approval are not configured in this release.</p>
          <p className="muted">This account starts with an unverified email. A handle or email address does not prove identity or provision a mailbox.</p>
        </> : null}
        <div className="bazid-v16-actions">{step > 0 ? <button type="button" className="bazid-v16-back" disabled={busy} onClick={() => { setError(""); setStep(step - 1); }}>Back</button> : <span />}<button type="submit" disabled={busy}>{busy ? "Creating…" : step === 4 ? "Create BazID" : "Continue"}</button></div>
      </form><p className="muted">Already have a BazID? <Link href={`/bazid/sign-in?${new URLSearchParams(Array.from(search.entries())).toString()}`}>Sign in</Link></p>
    </section></main></div>;
}
export default function RegisterPage() { return <Suspense fallback={<main className="main">Loading registration…</main>}><RegisterContent /></Suspense>; }

/* BAZAARA_PLATFORM_SYNC_ACCESS_V1 */
