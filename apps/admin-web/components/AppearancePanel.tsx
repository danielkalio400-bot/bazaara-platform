"use client";

import { useEffect, useState, type FormEvent } from "react";
import { APPEARANCE_PALETTES, LAUNCH_APPS, type AppearancePalette } from "../../../packages/contracts/src/ecosystem";
import { consoleRequest, useResource } from "../../../packages/management-console/src/client";

type Setting = {
  market?: string;
  appId?: string;
  palette: AppearancePalette | "inherit";
  startsAt: string | null;
  endsAt: string | null;
  version: number;
  iconAssetId?:string|null;
};

const blank: Setting = { palette: "standard", startsAt: null, endsAt: null, version: 0 };

function dateField(value: string | null) {
  if (!value) return "";
  return new Date(Date.parse(value) + 3_600_000).toISOString().slice(0, 16);
}

export default function AppearancePanel() {
  const [market, setMarket] = useState("NG");
  const [appId, setApp] = useState("all");
  const [form, setForm] = useState<Setting>(blank);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [preview,setPreview] = useState(false);
  const path = "appearance/" + market + "/" + appId;
  const resource = useResource<{ appearance: Setting; history:Array<{id:string;createdAt:string;metadata:{toVersion?:number;palette?:Setting["palette"];startsAt?:string|null;endsAt?:string|null;iconAssetId?:string|null;reason?:string}}> }>(path);
  const matchesScope = form.market === market && form.appId === appId;
  useEffect(() => {
    if (resource.data) setForm(resource.data.appearance);
  }, [resource.data]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setMessage("");
    setSaving(true);
    try {
      const saved = await consoleRequest<{ appearance: Setting }>(path, {
        method: "PUT", body: JSON.stringify({ palette: form.palette, startsAt: form.startsAt, endsAt: form.endsAt, version: form.version, iconAssetId:form.palette==="inherit"?null:form.iconAssetId||null, reason }),
      });
      setForm(saved.appearance);
      setReason("");
      setMessage("Appearance saved.");
      resource.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Appearance could not be saved.");
      resource.refresh();
    } finally {
      setSaving(false);
    }
  }
  const changeDate = (field: "startsAt" | "endsAt", value: string) => {
    setForm(previous => ({ ...previous, [field]: value ? new Date(value + ":00+01:00").toISOString() : null }));
  };
  const publishedMedia = useResource<{records:Array<{id:string;title:string;market:string;publishedVersion:number|null}>}>(matchesScope ? "workspace/records?kind=media" : null);
  const color = form.palette === "inherit" ? null : APPEARANCE_PALETTES[form.palette];
  return <section className="panel">
    <h2>App appearance settings</h2>
    <p className="admin-seasonal-status">Seasonal Management <span className="badge">Coming Soon</span></p>
    <div className="toolbar">
      <label>Market <select aria-label="Market" value={market} disabled={saving} onChange={event => { setMarket(event.target.value); setMessage(""); setReason(""); }}>
        <option value="NG">Nigeria</option><option value="GH">Ghana</option>
      </select></label>
      <label>App <select aria-label="App" value={appId} disabled={saving} onChange={event => { setApp(event.target.value); setMessage(""); setReason(""); }}>
        <option value="all">All launch apps</option>
        {Object.entries(LAUNCH_APPS).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select></label>
    </div>
    {resource.loading && <p role="status">Loading appearance…</p>}
    {resource.error && <p role="alert">{resource.error}</p>}
    {resource.data && !resource.loading && matchesScope && <form onSubmit={submit}>
      <div className="toolbar">
        <label>Palette <select aria-label="Palette" value={form.palette} disabled={saving} onChange={event => setForm({ ...form, palette: event.target.value as Setting["palette"] })}>
          {appId !== "all" && <option value="inherit">Use all-app setting</option>}
          {Object.keys(APPEARANCE_PALETTES).map(key => <option key={key} value={key}>{key[0]!.toUpperCase() + key.slice(1)}</option>)}
        </select></label>
        {color && <span aria-label="Accent preview" style={{ display: "inline-block", width: 24, height: 24, borderRadius: 12, backgroundColor: color }}/>}
        <label>Starts at <input type="datetime-local" value={dateField(form.startsAt)} onChange={event => changeDate("startsAt", event.target.value)}/></label>
        <label>Ends at <input type="datetime-local" value={dateField(form.endsAt)} onChange={event => changeDate("endsAt", event.target.value)}/></label>
      </div>
      <div className="toolbar"><label>Web app icon <select value={form.iconAssetId ?? ""} disabled={form.palette==="inherit"||saving} onChange={event=>setForm({...form,iconAssetId:event.target.value||null})}>
        <option value="">Standard icon</option>
        {publishedMedia.data?.records.filter(asset=>asset.market===market && asset.publishedVersion!==null).map(asset=><option key={asset.id} value={asset.id}>{asset.title}</option>)}
      </select></label><a href="/media">Manage published icons</a></div>
      {publishedMedia.error && <p role="alert">{publishedMedia.error}</p>}
      <p className="muted">Leave the start time blank to apply now. Times use Africa/Lagos (WAT).</p>
      <div className="toolbar">
        <label>Reason <input required minLength={3} maxLength={500} value={reason} onChange={event => setReason(event.target.value)}/></label>
        <button className="secondary" type="button" onClick={()=>setPreview(current=>!current)}>{preview?"Hide preview":"Preview accent"}</button>
        <button type="submit" disabled={saving || reason.trim().length < 3}>{saving ? "Saving…" : form.startsAt ? "Schedule" : "Apply appearance"}</button>
      </div>
    </form>}
    {preview && matchesScope && <article className="admin-record-preview" style={{borderLeft:`6px solid ${color ?? "#075bff"}`}}>
      {form.iconAssetId && <img src={"/published-media/"+form.iconAssetId} alt="Web app icon preview" width={48} height={48}/>}
      <h3>{appId==="all"?"All launch apps":LAUNCH_APPS[appId as keyof typeof LAUNCH_APPS]}</h3><p>Accent · {form.palette}</p>
    </article>}
    {resource.data && <details><summary>Appearance history</summary><ul className="admin-record-history">{resource.data.history?.map(entry=><li key={entry.id}>
      <strong>Version {entry.metadata?.toVersion ?? "—"} · {entry.metadata?.palette}</strong>
      <p>{entry.metadata?.reason}</p>
      {entry.metadata?.palette && <button disabled={saving || !matchesScope} type="button" onClick={()=>{
        setForm(previous=>({...previous,palette:entry.metadata.palette!,iconAssetId:entry.metadata.iconAssetId??null,startsAt:null,endsAt:null}));
        setPreview(true);setMessage("Previous appearance loaded. Add a reason and apply to restore it.");
      }}>Preview previous appearance</button>}
    </li>)}</ul></details>}
    {message && <p role="status">{message}</p>}
  </section>;
}
