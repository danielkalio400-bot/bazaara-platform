"use client";

import { useEffect, useState, type FormEvent } from "react";
import { consoleRequest, useResource } from "../../../packages/management-console/src/client";

type Progressive = { missedThreshold:number; declinedThreshold:number; repeatWindowHours:number; firstRestrictionMinutes:number; repeatRestrictionMinutes:number; countMissed:boolean };
type Rules = { threshold: number; windowMinutes: number; restrictionMinutes: number; progressive?:Progressive };
type Policy = { enabled: boolean; rules: Rules | null; updatedAt: string | null };
const path = "drive-offer-policy";

export default function DriveOfferPolicyPanel() {
  const state = useResource<Policy>(path);
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [progressive, setProgressive] = useState(false);
  const [reason, setReason] = useState("");
  const [driver, setDriver] = useState("");
  const [restorationReason, setRestorationReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => { if (state.data) { setPolicy(state.data); setProgressive(Boolean(state.data.rules?.progressive)); } }, [state.data]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!policy) return;
    const form = new FormData(event.currentTarget);
    const fields = ["threshold", "windowMinutes", "restrictionMinutes"] as const;
    const hasRules = fields.every(field => Boolean(form.get(field)));
    const rules = hasRules ? {
      threshold: Number(form.get("threshold")), windowMinutes: Number(form.get("windowMinutes")),
      restrictionMinutes: Number(form.get("restrictionMinutes")),
      ...(progressive?{progressive:{
        missedThreshold:Number(form.get("missedThreshold")),declinedThreshold:Number(form.get("declinedThreshold")),
        repeatWindowHours:Number(form.get("repeatWindowHours")),firstRestrictionMinutes:Number(form.get("firstRestrictionMinutes")),
        repeatRestrictionMinutes:Number(form.get("repeatRestrictionMinutes")),countMissed:form.get("countMissed")==="on",
      }}:{}),
    } : null;
    setBusy(true);
    setNotice("");
    try {
      await consoleRequest(path + "/requests", {
        method: "POST",
        body: JSON.stringify({ enabled: policy.enabled, rules, reason, expectedUpdatedAt: policy.updatedAt }),
      });
      state.refresh();
      setReason("");
      setNotice("Submitted to Review Centre for a second employee’s decision.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not save the offer policy.");
      state.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function restore(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setNotice("");
    try {
      await consoleRequest(path + "/" + encodeURIComponent(driver.trim()) + "/restore", {
        method: "POST", body: JSON.stringify({ reason: restorationReason }),
      });
      setDriver("");
      setRestorationReason("");
      setNotice("Offer restriction cleared.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not clear the restriction.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel">
    <h2>Drive offer policy</h2>
    <p>Eligible missed or declined offers can pause new requests for a driver.</p>
    {state.error && <p role="alert">{state.error}</p>}
    {policy && <form onSubmit={save} key={policy.updatedAt ?? "initial"}>
      <div className="toolbar">
        <label><input type="checkbox" checked={policy.enabled} onChange={event => setPolicy({ ...policy, enabled: event.target.checked })} /> Enable restrictions</label>
        <label>Offer threshold <input name="threshold" type="number" min={2} max={100} defaultValue={policy.rules?.threshold} required={policy.enabled} /></label>
        <label>Window in minutes <input name="windowMinutes" type="number" min={10} max={10080} defaultValue={policy.rules?.windowMinutes} required={policy.enabled} /></label>
        <label>Restriction in minutes <input name="restrictionMinutes" type="number" min={1} max={10080} defaultValue={policy.rules?.restrictionMinutes} required={policy.enabled} /></label>
        <label><input type="checkbox" checked={progressive} onChange={event=>setProgressive(event.target.checked)}/> Progressive review</label>
        {progressive && <>
          <label>Count eligible missed offers <input type="checkbox" name="countMissed" defaultChecked={policy.rules?.progressive?.countMissed ?? false}/></label>
          {([
            ["missedThreshold","Missed offer threshold",2,100],["declinedThreshold","Declined offer threshold",2,100],
            ["repeatWindowHours","Repeat window in hours",1,720],["firstRestrictionMinutes","First restriction minutes",1,1440],
            ["repeatRestrictionMinutes","Repeated restriction minutes",1,10080],
          ] as const).map(([name,label,min,max])=><label key={name}>{label} <input type="number" name={name} min={min} max={max} required defaultValue={policy.rules?.progressive?.[name]}/></label>)}
        </>}
        <label>Reason <input minLength={3} maxLength={500} required value={reason} onChange={event => setReason(event.target.value)} /></label>
        <button type="submit" disabled={busy}>Submit for review</button>
      </div>
    </form>}
    <form onSubmit={restore} className="toolbar">
      <label>Driver BazID user ID <input maxLength={160} required value={driver} onChange={event => setDriver(event.target.value)} /></label>
      <label>Review reason <input minLength={3} maxLength={500} required value={restorationReason} onChange={event => setRestorationReason(event.target.value)} /></label>
      <button disabled={busy} type="submit">Clear offer restriction</button>
    </form>
    {notice && <p role="status">{notice}</p>}
  </section>;
}
