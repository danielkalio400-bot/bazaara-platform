"use client";

import { useState, type FormEvent } from "react";

export default function DriveVaultReset() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function reset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    if (data.get("pin") !== data.get("confirmation")) {
      setError("Enter the same vault passcode twice.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/native-bazid/drive-vault-reset", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          pin: data.get("pin"), currentPassword: data.get("currentPassword"), totpCode: data.get("totpCode") || undefined,
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw Error(result?.error?.message || "Vault passcode reset is unavailable. Try again.");
      setNotice("Your vault passcode was reset. Return to Drive and unlock My Documents with the new passcode.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Vault passcode reset is unavailable.");
    } finally {
      setBusy(false);
      form.reset();
    }
  }

  return <details>
    <summary>Reset Drive My Documents passcode</summary>
    <p>Confirm your BazID password and enter a fresh authenticator code if one is enabled. Resetting ends current vault access on all devices.</p>
    <form onSubmit={reset} className="form-stack">
      <label className="bazid-v16-field">Current BazID password<input name="currentPassword" type="password" autoComplete="current-password" maxLength={256} required/></label>
      <label className="bazid-v16-field">Authenticator code, if enabled<input name="totpCode" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6}/></label>
      <label className="bazid-v16-field">New six-digit vault passcode<input name="pin" type="password" autoComplete="off" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required/></label>
      <label className="bazid-v16-field">Confirm vault passcode<input name="confirmation" type="password" autoComplete="off" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required/></label>
      <button className="bz-button" disabled={busy}>{busy ? "Verifying…" : "Reset Drive vault passcode"}</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
  </details>;
}
