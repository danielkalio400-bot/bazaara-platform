"use client";

import Link from "next/link";
import { FormEvent, useRef, useState } from "react";
import { Button } from "@bazaara/design-system";
import { safeBazIdReturnTo } from "../../../lib/return-destination";
import { startAuthentication,type PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";

const API =
  process.env.NEXT_PUBLIC_API_BASE_URL ??
  "http://localhost:4000";

const PORTAL =
  process.env.NEXT_PUBLIC_BAZAARA_BASE_URL ??
  "http://localhost:3005";

const BAZID =
  process.env.NEXT_PUBLIC_BAZID_BASE_URL ??
  "http://localhost:3004";

const APP_DESTINATIONS: Record<string, string> = {
  ecosystem: PORTAL,
  shopping: process.env.NEXT_PUBLIC_SHOPPING_BASE_URL ?? "http://localhost:3003",
  food: process.env.NEXT_PUBLIC_FOOD_BASE_URL ?? "http://localhost:3007",
  grocery: process.env.NEXT_PUBLIC_GROCERY_BASE_URL ?? "http://localhost:3006",
  business: process.env.NEXT_PUBLIC_BUSINESS_BASE_URL ?? "http://localhost:3001",
  operations: process.env.NEXT_PUBLIC_OPERATIONS_BASE_URL ?? "http://localhost:3002",
  go: process.env.NEXT_PUBLIC_LOGISTICS_BASE_URL ?? "http://localhost:3008",
  pharmacy: process.env.NEXT_PUBLIC_PHARMACY_BASE_URL ?? "http://localhost:3011",
  pay: process.env.NEXT_PUBLIC_PAY_BASE_URL ?? "http://localhost:3010",
  drive: process.env.NEXT_PUBLIC_DRIVE_BASE_URL ?? "http://localhost:3009",
  sport: process.env.NEXT_PUBLIC_SPORT_BASE_URL ?? "http://localhost:3012",
};

const RETURN_ORIGINS = new Set(
  (process.env.NEXT_PUBLIC_BAZID_RETURN_ORIGINS ??
    "http://localhost:3001,http://localhost:3002,http://localhost:3003,http://localhost:3004,http://localhost:3005,http://localhost:3006,http://localhost:3007,http://localhost:3008,http://localhost:3009,http://localhost:3010,http://localhost:3011,http://localhost:3012,http://localhost:3013,http://localhost:3014,http://localhost:3015,http://localhost:3016,http://localhost:3017,http://localhost:3018,http://localhost:3019")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
);

for (const base of [PORTAL, BAZID, ...Object.values(APP_DESTINATIONS)]) {
  try {
    RETURN_ORIGINS.add(new URL(base).origin);
  } catch {
    // Invalid optional app base URLs are ignored.
  }
}

function getReturnDestination(): string {
  if (typeof window === "undefined") {
    return PORTAL;
  }

  const search = new URLSearchParams(
    window.location.search
  );

  const destination = safeBazIdReturnTo(search.get("returnTo"), search.get("from"));
  return destination === "/" ? PORTAL : destination;
}

export default function SignIn() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [step, setStep] = useState<"identifier" | "password">("identifier");
  const passwordRef = useRef<HTMLInputElement>(null);
  const [needTotp,setNeedTotp]=useState(false);
  async function passkey(){
    setBusy(true);setError("");
    try{
      const options=await fetch("/api/native-bazid/security-factors/auth/passkey/options",{method:"POST",headers:{"content-type":"application/json"},body:"{}"});const value=await options.json();if(!options.ok)throw new Error(value.error?.message||"Passkey sign-in is unavailable.");
      const response=await startAuthentication({optionsJSON:value.options as PublicKeyCredentialRequestOptionsJSON});
      const verified=await fetch("/api/native-bazid/security-factors/auth/passkey/verify",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({challengeId:value.challengeId,response})});const result=await verified.json();if(!verified.ok)throw new Error(result.error?.message||"Passkey could not be verified.");window.location.href=getReturnDestination();
    }catch(cause){setError(cause instanceof Error?cause.message:"Passkey sign-in failed.");}finally{setBusy(false);}
  }

  async function submit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (step === "identifier") {
      if (!identifier.trim()) return;
      setError(""); setStep("password");
      setTimeout(() => passwordRef.current?.focus(), 0);
      return;
    }

    setBusy(true);
    setError("");

    const form = new FormData(
      event.currentTarget
    );

    try {
      const response = await fetch(
        "/api/native-bazid/login-identifier",
        {
          method: "POST",

          credentials: "include",

          headers: {
            "content-type": "application/json"
          },

          body: JSON.stringify({
            identifier: identifier.trim(),
            password: form.get("password")
            ,totpCode:form.get("totpCode")||undefined
          })
        }
      );

      const body = await response
        .json()
        .catch(() => null);

      if (!response.ok) {
        if(body?.error?.fields?.totpCode)setNeedTotp(true);
        throw new Error(
          body?.message ?? body?.error?.message ??
          `Sign in failed (${response.status})`
        );
      }

      window.location.href =
        getReturnDestination();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Sign in failed"
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar-inner">
          <Link
            href="/"
            className="brand"
          >
            BAZAARA
            <span className="brand-dot">
              .
            </span>
          </Link>

          <span className="muted">
            BazID
          </span>
        </div>
      </header>

      <main className="main bazid-cloud-main">
        <aside className="bazid-cloud-intro" aria-label="BazID account overview">
          <span className="bazid-cloud-mark">B</span>
          <p className="eyebrow">BazID Account</p>
          <h1>Sign in once. Continue everywhere.</h1>
          <p>
            Access Bazaara apps, payments, shopping, communication and account
            security with one calm identity screen.
          </p>
          <div className="bazid-cloud-trust" aria-label="Security highlights">
            <span>Passkey ready</span>
            <span>Two-step aware</span>
            <span>Private by default</span>
          </div>
        </aside>

        <section className="auth-wrap panel bazid-cloud-card">
          <div className="bazid-cloud-card-head">
            <span className="bazid-cloud-avatar">B</span>
            <div>
              <div className="eyebrow">
                BazID
              </div>

              <h1>
                Sign in to Bazaara
              </h1>
            </div>
          </div>

          <p className="muted">
            One secure account for Shopping,
            payments, delivery and the Bazaara
            ecosystem.
          </p>

          <form
            className="form-stack"
            onSubmit={submit}
          >
            {error ? (
              <div
                className="form-error"
                role="alert"
              >
                {error}
              </div>
            ) : null}

            {step === "identifier" ? <label className="bazid-v16-field">Email, @handle or verified phone
              <input name="identifier" type="text" autoComplete="username" required maxLength={320} value={identifier} onChange={(event) => setIdentifier(event.target.value)} />
              <small>Use your email address, public @handle or a verified phone in international format, such as +234….</small>
            </label> : <>
              <div className="bazid-v16-identifier"><span>{identifier}</span><button type="button" onClick={() => { setStep("identifier"); setError(""); }}>Change</button></div>
              <label className="bazid-v16-field">Password<input ref={passwordRef} name="password" type="password" autoComplete="current-password" maxLength={256} required /></label>
              {needTotp?<label className="bazid-v16-field">Authenticator code<input name="totpCode" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" minLength={6} maxLength={6} required/></label>:null}
              <Link href="/bazid/recovery">Forgot your password?</Link>
            </>}

            <Button
              type="submit"
              disabled={busy}
            >
              {busy
                ? "Signing in..."
                : step === "identifier" ? "Continue" : "Sign in"}
            </Button>
          </form>
          <div className="bazid-cloud-actions">
            <button className="bazid-outline-button bazid-passkey-button" type="button" disabled={busy} onClick={()=>void passkey()}>Use a passkey</button>
            <span>or continue with password</span>
          </div>
          <p className="muted" style={{fontSize: 13}}>Password sign-in may ask for your authenticator code. Passkeys use your device unlock on the configured BazID domain.</p>

          <p
            className="muted"
            style={{ marginBottom: 0 }}
          >
            New to Bazaara?{" "}

            <Link
              href="/bazid/register"
              onClick={(event:import("react").MouseEvent<HTMLAnchorElement>) => {
                const params = new URLSearchParams(window.location.search);
                const returnTo = params.get("returnTo");
                const from = params.get("from");
                if (!returnTo && !from) return;
                event.preventDefault();
                const next = new URLSearchParams();
                if (returnTo) next.set("returnTo", returnTo);
                if (from) next.set("from", from);
                window.location.href = `/bazid/register?${next.toString()}`;
              }}
              style={{
                color: "var(--bz-indigo)",
                fontWeight: 750
              }}
            >
              Create a BazID
            </Link>
          </p>
        </section>
      </main>
    </div>
  );
}
