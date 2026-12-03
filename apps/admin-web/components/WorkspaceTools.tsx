"use client";

import {useEffect, useState, type FormEvent} from "react";
import {consoleRequest, useResource} from "../../../packages/management-console/src/client";
import {ReleaseRuns} from "./ReleaseRuns";
import {ADMIN_WORKSPACE_GROUPS} from "../../../packages/contracts/src/admin-portfolio";
import {LAUNCH_APPS} from "../../../packages/contracts/src/ecosystem";

type Kind = "website" | "development" | "release" | "incident" | "announcement" | "media" | "access" | "policy" | "knowledge" | "commission";
type RecordSummary = {id:string; kind:Kind; status:string; title:string; version:number; appId:string; market:string; updatedAt:string; publishedTitle:string|null;publishedVersion:number|null; publishAt:string|null; expiresAt:string|null; submittedBy:string|null};
type Detail = {record:RecordSummary & {payload:Record<string,unknown>;publishedPayload:Record<string,unknown>|null}; requester:{id:string;displayName:string|null}|null; flag:{enabled:boolean;updatedAt:string}|null; history:Array<{version:number;status:string;note:string;actorId:string;createdAt:string}>};
type Flag = {key:string; enabled:boolean; updatedAt:string};
type Field = {key:string; label:string; type?:"text"|"textarea"|"url"|"datetime-local"|"file"|"links"; required?:boolean; options?:Record<string,string>};

const pages:Record<Kind,{heading:string; item:string; fields:Field[]}> = {
  commission:{heading:"Food commission reviews",item:"commission proposal",fields:[
    {key:"operation",label:"Operation",options:{create:"Create a rate",toggle:"Change an existing policy status"}},
    {key:"scope",label:"New policy scope",options:{GLOBAL:"Global",RESTAURANT:"Restaurant"}},
    {key:"restaurantId",label:"Restaurant ID (for a restaurant-specific rate)"},
    {key:"rateBps",label:"New rate in basis points (100 = 1%)"},
    {key:"effectiveFrom",label:"New policy start (WAT)",type:"datetime-local"},
    {key:"effectiveTo",label:"New policy expiry (WAT, optional)",type:"datetime-local"},
    {key:"policyId",label:"Existing policy ID (for status changes)"},
    {key:"active",label:"Existing policy status",options:{true:"Active",false:"Inactive"}},
  ]},
  knowledge:{heading:"Public help articles",item:"knowledge draft",fields:[
    {key:"language",label:"Language",options:{en:"English",pcm:"Nigerian Pidgin"}},
    {key:"body",label:"Public article text",type:"textarea",required:true},
  ]},
  website:{heading:"Pages",item:"page draft",fields:[
    {key:"page",label:"Page",options:{home:"Homepage",about:"About Bazaara",help:"Help centre",navigation:"Navigation"}},
    {key:"heading",label:"Heading",required:true},{key:"body",label:"Content",type:"textarea"},{key:"links",label:"Navigation links",type:"links"},{key:"mediaId",label:"Published media asset ID (optional)"},
  ]},
  development:{heading:"Review & test",item:"development review",fields:[
    {key:"notes",label:"Change and test notes",type:"textarea"},
    {key:"source",label:"Source or code review URL",type:"url"},{key:"checks",label:"Build checks URL",type:"url"},{key:"preview",label:"Test preview URL",type:"url"},
  ]},
  release:{heading:"Release queue",item:"release",fields:[
    {key:"channel",label:"Channel",options:{website:"Website",expo:"Expo update",native:"Native release"}},
    {key:"environment",label:"Target",options:{test:"Internal test",staging:"Staging",production:"Production"}},
    {key:"checks",label:"Build checks URL",type:"url",required:true},{key:"rollbackTarget",label:"Rollback target",type:"textarea"},
  ]},
  incident:{heading:"Incident queue",item:"incident",fields:[
    {key:"severity",label:"Severity",options:{low:"Low",medium:"Medium",high:"High",critical:"Critical"}},
    {key:"detail",label:"Incident details",type:"textarea",required:true},
  ]},
  announcement:{heading:"Publication queue",item:"announcement",fields:[
    {key:"message",label:"Message",type:"textarea",required:true},
    {key:"startsAt",label:"Publish time (WAT)",type:"datetime-local"},{key:"endsAt",label:"Expiry (WAT)",type:"datetime-local"},
  ]},
  media:{heading:"Asset library",item:"asset",fields:[
    {key:"description",label:"Usage and description",type:"textarea"},{key:"data",label:"PNG, JPEG or WebP · max 132 KiB",type:"file"},
  ]},
  policy:{heading:"Policy versions",item:"policy draft",fields:[]},
  access:{heading:"Access requests",item:"staff access request",fields:[
    {key:"userId",label:"BazID account ID",required:true},
  ]},
};

const actionLabels:Record<string,string> = {submit:"Send for review",approve:"Approve",return:"Request changes",reject:"Reject",publish:"Publish",restore:"Restore as draft",unpublish:"Withdraw publication",resolve:"Resolve incident"};
const captions:Record<string,string> = {IN_REVIEW:"In review",RECORDED:"Recorded",DRAFT:"Draft",RETURNED:"Returned",REJECTED:"Rejected",PUBLISHED:"Published",RESOLVED:"Resolved",OPEN:"Open",APPROVED:"Approved"};
const statusTones: Record<string, string> = {
  APPROVED: "success", PUBLISHED: "success", RESOLVED: "success",
  IN_REVIEW: "warning", RETURNED: "warning", OPEN: "warning",
  REJECTED: "danger",
};
const formatTime = (value:string) => new Intl.DateTimeFormat("en-NG",{dateStyle:"medium",timeStyle:"short",timeZone:"Africa/Lagos"}).format(new Date(value));
const recordPath = (kind:Kind) => "admin/"+ADMIN_WORKSPACE_GROUPS[kind];
const watField = (value:string) => value ? new Date(Date.parse(value) + 3_600_000).toISOString().slice(0,16) : "";
const display = (payload:Record<string,unknown>, field:Field) => {
  const value = payload[field.key];
  if (field.type==="links" && Array.isArray(value)) return value.map(link => link.label + " | " + link.href).join("\n");
  if (typeof value==="number" || typeof value==="boolean") return String(value);
  if (typeof value==="string") return field.type==="datetime-local" ? watField(value) : value;
  return field.options ? Object.keys(field.options)[0] : "";
};

function State({loading,error,retry}:{loading:boolean;error:string;retry:()=>void}) {
  return <>{loading && <p role="status">Loading records…</p>}{error && <p role="alert">{error} <button type="button" onClick={retry}>Retry</button></p>}</>;
}

async function uploadedImage(file:File) {
  if (!["image/png","image/jpeg","image/webp"].includes(file.type) || file.size>135000) {
    throw new Error("Choose a PNG, JPEG or WebP image under 132 KiB.");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return {mime:file.type,data:btoa(binary)};
}

function Preview({title,payload}:{title:string;payload:Record<string,unknown>}) {
  const source = ["image/png","image/jpeg","image/webp"].includes(String(payload.mime)) && /^[A-Za-z0-9+/]+=*$/.test(String(payload.data ?? ""))
    ? "data:" + payload.mime + ";base64," + payload.data : "";
  return <article className="admin-record-preview">
    {source && <img src={source} alt={title}/>}
    {typeof payload.mediaId==="string" && /^[a-f0-9-]{36}$/i.test(payload.mediaId) && <img src={"/published-media/"+payload.mediaId} alt=""/>}
    <h3>{String(payload.heading || title)}</h3>
    {["body","message","description","detail","notes","rollbackTarget"].map(key => typeof payload[key]==="string" && payload[key] ? <p key={key}>{payload[key]}</p> : null)}
    {Array.isArray(payload.links) && <ul>{payload.links.map((link,index)=><li key={index}>{link.label} <small>{link.href}</small></li>)}</ul>}
    {["source","checks","preview"].map(key => typeof payload[key]==="string" && payload[key].startsWith("https://") &&
      <a key={key} href={payload[key]} target="_blank" rel="noreferrer">{key==="source"?"Open source review":key==="checks"?"View build checks":"Open test preview"} ↗</a>)}
  </article>;
}

function Editor({kind,detail,onSaved}:{kind:Kind;detail?:Detail;onSaved:(record:RecordSummary)=>void}) {
  const record = detail?.record;
  const [preview,setPreview] = useState<{title:string;payload:Record<string,unknown>}|null>(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const spec = pages[kind];
  const flags = useResource<{flags:Flag[]}>(kind==="policy"?"admin/feature-flags":null);
  const access = useResource<{roles:Array<{key:string;name:string}>}>(kind==="access"?"admin/roles":null);
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      let payload:Record<string,unknown> = {};
      for (const field of spec.fields) {
        const value = form.get(field.key);
        if (field.type==="file") {
          if (value instanceof File && value.size) Object.assign(payload,await uploadedImage(value));
          else if (record) Object.assign(payload,{mime:record.payload.mime,data:record.payload.data});
          else throw new Error("Select an image to upload.");
        } else if (field.type==="datetime-local") {
          payload[field.key] = value ? new Date(String(value) + ":00+01:00").toISOString() : null;
        } else if (field.type==="links") {
          payload[field.key] = String(value ?? "").split("\n").filter(line=>line.trim()).map(line=>{
            const [label,href,...extra] = line.split("|").map(part=>part.trim());
            if (!label || !/^#[a-z][a-z0-9-]*$/.test(href ?? "") || extra.length) throw new Error("Enter each link as Label | #section.");
            return {label,href};
          });
        } else payload[field.key] = String(value ?? "").trim();
      }
      if (kind==="website" && !payload.mediaId) payload.mediaId=null;
      if (kind==="policy") {
        const flag=flags.data?.flags.find(item=>item.key===form.get("flag"));
        if (!flag) throw new Error("Select a current feature flag.");
        Object.assign(payload,{key:flag.key,expectedUpdatedAt:flag.updatedAt,enabled:form.get("enabled")==="on"});
      }
      if (kind==="commission") {
        if (payload.operation==="toggle") payload={operation:"toggle",policyId:payload.policyId,active:payload.active==="true"};
        else {
          if (payload.rateBps==="" || !payload.effectiveFrom) throw new Error("Enter a rate and effective time.");
          payload={operation:"create",scope:payload.scope,restaurantId:payload.restaurantId||null,rateBps:Number(payload.rateBps),
            effectiveFrom:payload.effectiveFrom,effectiveTo:payload.effectiveTo||null};
        }
      }
      if (kind==="access") payload.roleKey=String(form.get("assignedRole") ?? "");
      const title = String(form.get("title")).trim();
      const note = String(form.get("note")).trim();
      const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
      if (action==="preview") {
        setPreview({title,payload});
        return;
      }
      if (note.length<3) throw new Error("Record a reason with at least 3 characters.");
      const body = record ? {title,payload,note,version:record.version}
        : {title,payload,note,kind,appId:kind==="website"?"website":kind==="commission"?"food":String(form.get("appId")),market:String(form.get("market"))};
      const saved = await consoleRequest<{record:RecordSummary}>(record?recordPath(kind)+"/"+record.id:recordPath(kind),{
        method:record?"PUT":"POST",body:JSON.stringify(body),
      });
      setPreview(null);
      onSaved(saved.record);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Save failed.");
    } finally { setBusy(false); }
  }
  return <form className="admin-record-form" onSubmit={submit}>
    <h2>{record?(kind==="media"?"Replace draft":"Edit " + spec.item):"New " + spec.item}</h2>
    <label>Title <input name="title" maxLength={140} required defaultValue={record?.title}/></label>
    {!record && <div className="admin-field-row">
      {kind!=="website" && kind!=="commission" && <label>Application <select name="appId" defaultValue={kind==="access"?"operations":kind==="announcement"?"shopping":"website"}>
        {Object.entries(LAUNCH_APPS).map(([key,name])=><option key={key} value={key}>{name}</option>)}
      </select></label>}
      <label>{kind==="policy"?"Scope":"Market"} <select name="market"><option value="NG">{kind==="policy"?"Global feature flag register":"Nigeria"}</option>{kind!=="policy" && <option value="GH">Ghana</option>}</select></label>
    </div>}
    {kind==="policy" && <>
      <State {...flags} retry={flags.refresh}/>
      <label>Feature flag <select name="flag" required defaultValue={String(record?.payload.key ?? "")}>
        <option value="">Select a feature flag</option>{flags.data?.flags.map(flag=><option value={flag.key} key={flag.key}>{flag.key} · {flag.enabled?"On":"Off"}</option>)}
      </select></label>
      <label>New availability <select name="enabled" defaultValue={record?.payload.enabled?"on":"off"}><option value="off">Off</option><option value="on">On</option></select></label>
    </>}
    {kind==="access" && <>
      <State {...access} retry={access.refresh}/>
      <label>Operations role <select name="assignedRole" required><option value="">Select a role</option>{access.data?.roles.map(role=><option value={role.key} key={role.key}>{role.name}</option>)}</select></label>
    </>}
    {spec.fields.map(field => <label key={field.key}>{field.label}
      {field.options ? <select name={field.key} defaultValue={display(record?.payload ?? {},field)}>
        {Object.entries(field.options).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select>
        : field.type==="textarea" || field.type==="links" ? <textarea name={field.key} rows={field.type==="links"?3:5} maxLength={field.key==="message"?1500:kind==="knowledge"?12000:3000} required={field.required} defaultValue={display(record?.payload ?? {},field)}
          placeholder={field.type==="links"?"Services | #apps":undefined}/>
        : field.type==="file" ? <input name={field.key} type="file" accept="image/png,image/jpeg,image/webp"/>
        : <input name={field.key} type={field.type ?? "text"} required={field.required} maxLength={field.key==="heading"?120:800} defaultValue={display(record?.payload ?? {},field)}/>}
    </label>)}
    <label>Reason for change <input name="note" maxLength={500}/></label>
    {error && <p role="alert">{error}</p>}
    <div className="admin-record-actions">
      <button type="submit" value="preview" disabled={busy} className="secondary">Preview</button>
      <button type="submit" value="save" disabled={busy}>{busy?"Saving…":kind==="incident"?"Save incident":"Save draft"}</button>
    </div>
    {preview && <Preview title={preview.title} payload={preview.payload}/>}
  </form>;
}

function RecordDetail({id,kind,onChange}:{id:string;kind?:Kind;onChange:(record:RecordSummary)=>void}) {
  const reviewOnly = kind === undefined;
  const path = (kind ? recordPath(kind) : "admin/reviews") + "/" + id;
  const resource = useResource<Detail>(path);
  const [notice,setNotice] = useState("");
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const detail = resource.data;
  const record = detail?.record;
  if (!detail || !record) return <section className="panel"><State {...resource} retry={resource.refresh}/></section>;
  const submission = detail.history.find(item=>item.status==="IN_REVIEW");
  const publicRecord = ["website","media","announcement","knowledge"].includes(record.kind);
  const actions = [
    ...(["DRAFT","RETURNED"].includes(record.status)?["submit"]:[]),
    ...(record.status==="IN_REVIEW"?(["refund","drive-offer-policy","drive-offer-appeal","service-fee-review"].includes(record.kind)?["reject","approve"]:["return","reject","approve"]):[]),
    ...(record.status==="APPROVED"?["publish"]:[]),
    ...(record.status==="OPEN"?["resolve"]:[]),
    ...(publicRecord && record.publishedVersion!==null && record.status!=="IN_REVIEW"?["unpublish"]:[]),
    ...(publicRecord && record.status!=="IN_REVIEW" && detail.history.some(row=>row.status==="PUBLISHED")?["restore"]:[]),
  ];
  const available = reviewOnly ? actions.filter(action=>["return","reject","approve"].includes(action)) : actions;
  async function change(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!record) return;
    const fields = new FormData(event.currentTarget);
    const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
    if (!action || !available.includes(action)) return;
    const note = String(fields.get("note")).trim();
    if(note.length<3) { setError("Record a decision note."); return; }
    const evidence = String(fields.get("evidence") ?? "").trim();
    if(action==="publish" && record.kind==="release" && !evidence) { setError("Enter the HTTPS evidence for the completed rollout."); return; }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const updated = await consoleRequest<{record:RecordSummary}>(path+"/transition",{
        method:"POST",
        body:JSON.stringify({action,version:record.version,note,...(action==="restore"?{revision:Number(fields.get("revision"))}:{}),...(evidence?{evidence}:{})}),
      });
      setNotice((captions[updated.record.status] ?? updated.record.status) + ".");
      resource.refresh();
      onChange(updated.record);
    } catch(cause) { setError(cause instanceof Error ? cause.message : "Action failed."); }
    finally { setBusy(false); }
  }
  return <section className="panel admin-record-detail">
    <header className="admin-record-header"><h2>{record.title}</h2><span className="badge" data-admin-status={statusTones[record.status] ?? "neutral"}>{captions[record.status]} · v{record.version}</span></header>
    <p className="muted">{LAUNCH_APPS[record.appId as keyof typeof LAUNCH_APPS] ?? record.appId} · {record.market === "NG"?"Nigeria":"Ghana"} · {formatTime(record.updatedAt)} WAT</p>
    {record.publishedVersion!==null && <p>Published version {record.publishedVersion}{record.publishAt && Date.parse(record.publishAt)>Date.now()?" · Scheduled "+formatTime(record.publishAt)+" WAT":""}{record.expiresAt?" · Expires "+formatTime(record.expiresAt)+" WAT":""}</p>}
    {detail.requester && <p>Submitted by {detail.requester.displayName || detail.requester.id}
      {submission && " · "+formatTime(submission.createdAt)+" WAT"}</p>}
    {reviewOnly && submission && <p>Reason for change · {submission.note}</p>}
    {reviewOnly && detail.record.publishedPayload && record.status==="IN_REVIEW"
      ? <div className="admin-review-comparison">
          <div><h3>Current published version</h3><Preview title={record.publishedTitle ?? record.title} payload={detail.record.publishedPayload}/></div>
          <div><h3>Proposed version</h3><Preview title={record.title} payload={record.payload}/></div>
        </div>
      : <Preview title={record.title} payload={record.payload}/>}
    {record.kind==="access" && <p>Account {String(record.payload.userId)} · {String(record.payload.roleKey)}</p>}
    {record.kind==="policy" && <dl>
      <dt>Feature flag</dt><dd>{String(record.payload.key)}</dd>
      <dt>Current availability</dt><dd>{detail.flag ? detail.flag.enabled ? "On" : "Off" : "Unavailable"}</dd>
      <dt>Proposed availability</dt><dd>{record.payload.enabled ? "On" : "Off"}</dd>
    </dl>}
    {reviewOnly && record.kind==="policy" && detail.flag && record.status==="IN_REVIEW" &&
      detail.flag.updatedAt !== record.payload.expectedUpdatedAt && <p role="alert">The flag changed after submission. Return or reject the request.</p>}
    {record.kind==="release" && <p>{String(record.payload.channel)} · {String(record.payload.environment)}. Approved external rollouts can be recorded here with evidence.</p>}
    {record.kind==="commission" && <dl>
      <dt>Operation</dt><dd>{record.payload.operation==="toggle"?"Change status":"Create rate"}</dd>
      {record.payload.operation==="toggle" ? <>
        <dt>Policy ID</dt><dd>{String(record.payload.policyId)}</dd><dt>Status</dt><dd>{record.payload.active?"Active":"Inactive"}</dd>
      </> : <>
        <dt>Scope</dt><dd>{String(record.payload.restaurantId ?? record.payload.scope)}</dd>
        <dt>Rate</dt><dd>{Number(record.payload.rateBps)/100}%</dd>
        <dt>Effective from</dt><dd>{formatTime(String(record.payload.effectiveFrom))} WAT</dd>
        <dt>Effective through</dt><dd>{record.payload.effectiveTo?formatTime(String(record.payload.effectiveTo))+" WAT":"Open ended"}</dd>
      </>}
    </dl>}
    {(record.kind as string)==="service-fee-review" && <dl>
      <dt>Service</dt><dd>{String(record.payload.service)}</dd>
      <dt>Requested rate</dt><dd>{Number(record.payload.proposedBps)/100}%</dd>
      <dt>Reason</dt><dd>{String(record.payload.reason)}</dd>
      {typeof record.payload.expectedFeeBps === "number" ? <>
      <dt>Fee at submission</dt><dd>{record.payload.expectedFeeBps / 100}%</dd>
      <dt>Effect</dt><dd>Approval applies the new customer fee to future checkouts or quotes.</dd>
    </> : <><dt>Effect</dt><dd>Approval records the review decision.</dd></>}
    </dl>}
    {(record.kind as string)==="drive-offer-appeal" && <dl>
      <dt>Support case</dt><dd>{String(record.payload.caseId)}</dd>
      <dt>Original restriction</dt><dd>{String(record.payload.restrictionId)}</dd>
      <dt>Recommended outcome</dt><dd>{String(record.payload.outcome)}</dd>
      <dt>Operations evidence</dt><dd>{String(record.payload.evidence)}</dd>
    </dl>}
    {(record.kind as string)==="drive-offer-policy" && <dl>
      <dt>Offer restriction</dt><dd>{record.payload.enabled ? "Enable" : "Disable"}</dd>
      {record.payload.rules && typeof record.payload.rules === "object" ? <>
        <dt>Offer threshold</dt><dd>{String((record.payload.rules as Record<string,unknown>).threshold)}</dd>
        <dt>Observation window</dt><dd>{String((record.payload.rules as Record<string,unknown>).windowMinutes)} minutes</dd>
        <dt>Restriction duration</dt><dd>{String((record.payload.rules as Record<string,unknown>).restrictionMinutes)} minutes</dd>
      </> : null}
      {(() => {
        const rules = record.payload.rules as {progressive?:Record<string,unknown>} | null;
        const progressive = rules?.progressive;
        if (!progressive) return null;
        return <>
          <dt>Count eligible missed offers</dt><dd>{progressive.countMissed?"Yes":"No"}</dd>
          <dt>Missed threshold</dt><dd>{String(progressive.missedThreshold)}</dd>
          <dt>Declined threshold</dt><dd>{String(progressive.declinedThreshold)}</dd>
          <dt>Repeat window</dt><dd>{String(progressive.repeatWindowHours)} hours</dd>
          <dt>First restriction</dt><dd>{String(progressive.firstRestrictionMinutes)} minutes</dd>
          <dt>Repeat restriction</dt><dd>{String(progressive.repeatRestrictionMinutes)} minutes</dd>
        </>;
      })()}
      <dt>Reason</dt><dd>{String(record.payload.reason)}</dd>
    </dl>}
    {(record.kind as string)==="refund" && <dl>
      <dt>Payment intent</dt><dd>{String(record.payload.paymentIntentId)}</dd>
      <dt>Refund amount in minor units</dt><dd>{String(record.payload.amountMinor)}</dd>
      <dt>Reason</dt><dd>{String(record.payload.reason)}</dd>
      {typeof record.payload.refundId==="string" && <><dt>Queued refund</dt><dd>{record.payload.refundId}</dd></>}
    </dl>}
    {record.kind==="incident" && <p>Severity · {String(record.payload.severity)}</p>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {available.length>0 && <form className="admin-record-form" onSubmit={change} key={record.version}>
      <label>Decision note <input name="note" required minLength={3} maxLength={500}/></label>
      {record.kind==="release" && available.includes("publish") && <label>Rollout evidence URL <input name="evidence" type="url" maxLength={800}/></label>}
      {available.includes("restore") && <label>Published revision <select name="revision">{detail.history.filter(row=>row.status==="PUBLISHED").map(row=><option key={row.version} value={row.version}>v{row.version}</option>)}</select></label>}
      <div className="admin-record-actions">{available.map(action=><button key={action} type="submit" value={action} className={action==="reject"?"admin-danger":action==="return"?"secondary":undefined} disabled={busy}>
        {action==="publish" ? ({release:"Record rollout",development:"Record verification",access:"Grant approved access",policy:"Apply approved policy"}[record.kind as "release"|"development"|"access"|"policy"] ?? "Publish") : actionLabels[action]}
      </button>)}</div>
    </form>}
    {!reviewOnly && ["DRAFT","RETURNED","OPEN","PUBLISHED","RECORDED"].includes(record.status) && record.kind!=="access" && <details>
      <summary>{record.kind==="media"?"Replace draft":"Edit record"}</summary>
      <Editor key={record.version} detail={detail} kind={record.kind} onSaved={updated=>{resource.refresh();onChange(updated);}}/>
    </details>}
    {record.kind==="media" && record.publishedVersion!==null && <><p>Asset ID <code>{id}</code></p><a href={"/published-media/"+id} target="_blank" rel="noreferrer">Open published asset ↗</a></>}
    {!reviewOnly && ["release","development"].includes(record.kind) && <ReleaseRuns record={record}/>}
    <details><summary>Version history</summary><ol className="admin-record-history">{detail.history.map(revision=><li key={revision.version}>
      <strong>v{revision.version} · {captions[revision.status]}</strong> <small>{formatTime(revision.createdAt)} WAT</small><p>{revision.note}</p>
    </li>)}</ol></details>
  </section>;
}

function RecordList({rows,selected,onSelect}:{rows:RecordSummary[];selected:string;onSelect:(id:string)=>void}) {
  return rows.length ? <ul className="admin-record-list">{rows.map(row=><li key={row.id}>
    <button type="button" className="secondary" aria-pressed={selected===row.id} onClick={()=>onSelect(row.id)}>
      <strong>{row.title}</strong><small>{LAUNCH_APPS[row.appId as keyof typeof LAUNCH_APPS] ?? row.appId} · {row.market} · {row.status==="PUBLISHED" && row.publishAt && Date.parse(row.publishAt)>Date.now()?"Scheduled":captions[row.status]}</small>
    </button>
  </li>)}</ul> : <p>No matching records.</p>;
}

function RecordPagination({total,limit,page,onPage}:{total:number;limit:number;page:number;onPage:(page:number)=>void}) {
  if (total<=limit && page===1) return null;
  return <div className="admin-pagination">
    <button type="button" className="secondary" disabled={page<=1} onClick={()=>onPage(page-1)}>Previous</button>
    <span>Page {page} · {total} records</span>
    <button type="button" className="secondary" disabled={page*limit>=total || page>=1000} onClick={()=>onPage(page+1)}>Next</button>
  </div>;
}

export function WorkspaceTool({kind}:{kind:Kind}) {
  const spec = pages[kind];
  const [selected,setSelected] = useState("");
  const [adding,setAdding] = useState(false);
  const [query,setQuery] = useState("");
  const [search,setSearch] = useState("");
  const [status,setStatus] = useState("");
  const [page,setPage] = useState(1);
  const [feedback,setFeedback] = useState("");
  const filters = new URLSearchParams({ q: search, page: String(page), ...(status ? { status } : {}) });
  const resource = useResource<{records:RecordSummary[];total:number;limit:number}>(recordPath(kind)+"?"+filters);
  const rows = resource.data?.records ?? [];
  const current = selected || (!adding ? rows[0]?.id : "");
  function changePage(next:number) {setSelected("");setPage(next);}
  function saved(record:RecordSummary) {setFeedback(kind==="incident"?"Incident saved.":"Draft saved.");setSelected(record.id);setAdding(false);resource.refresh();}
  return <div className="admin-workspace-grid">
    <section className="panel">
      <header className="admin-record-header"><h2>{spec.heading}</h2><button type="button" onClick={()=>{setAdding(true);setSelected("");}}>New {spec.item}</button></header>
      <form className="toolbar" onSubmit={event=>{event.preventDefault();setSearch(query.trim());changePage(1);}}>
        <label>Search records <input type="search" maxLength={140} value={query} onChange={event=>setQuery(event.target.value)}/></label>
        <label>Status <select value={status} onChange={event=>{setStatus(event.target.value);changePage(1);}}><option value="">All statuses</option>{Object.entries(captions).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
        <button type="submit" className="secondary">Search</button>
      </form>
      {feedback && <p role="status">{feedback}</p>}
      <State {...resource} retry={resource.refresh}/>
      {resource.data && <>
        <RecordList rows={rows} selected={current} onSelect={id=>{setAdding(false);setSelected(id);}}/>
        <RecordPagination total={resource.data.total} limit={resource.data.limit} page={page} onPage={changePage}/>
      </>}
    </section>
    {adding ? <section className="panel"><Editor kind={kind} onSaved={saved}/></section>
      : current ? <RecordDetail key={current} id={current} kind={kind} onChange={()=>resource.refresh()}/>
      : <section className="panel"><h2>{spec.item.charAt(0).toUpperCase()+spec.item.slice(1)} details</h2><p>Select a record or create a new {spec.item}.</p></section>}
  </div>;
}

export function ReviewQueue() {
  const [state,setState] = useState("pending");
  const [query,setQuery] = useState("");
  const [search,setSearch] = useState("");
  const [page,setPage] = useState(1);
  const [selected,setSelected] = useState("");
  const [result,setResult] = useState("");
  useEffect(()=>{
    const record = new URLSearchParams(window.location.search).get("record");
    if (record && /^[a-f0-9-]{36}$/i.test(record)) setSelected(record);
  },[]);
  const filters = new URLSearchParams({ state, q: search, page: String(page) });
  const resource = useResource<{records:RecordSummary[];count:number;limit:number}>("admin/reviews?"+filters);
  const rows = resource.data?.records ?? [];
  const current = selected || rows[0]?.id;
  function changePage(next:number) {setSelected("");setPage(next);}
  return <div className="admin-workspace-grid">
    <section className="panel"><h2>Approval queue</h2>
      <div className="admin-record-actions" aria-label="Review status">{[["pending","Pending"],["approved","Approved"],["returned","Returned"],["rejected","Rejected"]].map(([value,label])=><button type="button" key={value} className="secondary" aria-pressed={state===value} onClick={()=>{setState(value);changePage(1);}}>{label}</button>)}</div>
      <form className="toolbar admin-review-search" onSubmit={event=>{event.preventDefault();setSearch(query.trim());changePage(1);}}>
        <label>Search requests<input type="search" maxLength={140} value={query} onChange={event=>setQuery(event.target.value)}/></label>
        <button type="submit" className="secondary">Search</button>
      </form>
      {result && <p role="status">{result}</p>}
      <State {...resource} retry={resource.refresh}/>
      {resource.data && <>
        <RecordList rows={rows} selected={current ?? ""} onSelect={setSelected}/>
        <RecordPagination total={resource.data.count} limit={resource.data.limit} page={page} onPage={changePage}/>
      </>}
    </section>
    {current && <RecordDetail key={current} id={current} onChange={record=>{setResult(record.title+" · "+captions[record.status]);setSelected("");resource.refresh();}}/>}
  </div>;
}

export function Monitoring() {
  const health = useResource<{api:string;database:string;responseMs:number|null;checkedAt:string;uptimeSeconds:number;rssBytes:number}>("admin/monitoring");
  return <>
    <section className="panel"><header className="admin-record-header"><h2>Service health</h2><button onClick={health.refresh}>Check now</button></header>
      <State {...health} retry={health.refresh}/>
      {health.data && <dl><dt>Platform API</dt><dd>{health.data.api}</dd><dt>PostgreSQL</dt><dd>{health.data.database}</dd>
        <dt>Database response</dt><dd>{health.data.responseMs===null?"Unavailable":health.data.responseMs+" ms"}</dd>
        <dt>API process uptime</dt><dd>{health.data.uptimeSeconds.toLocaleString("en-NG")} s</dd>
        <dt>API process memory</dt><dd>{(health.data.rssBytes/1048576).toFixed(1)} MiB</dd><dt>Checked</dt><dd>{formatTime(health.data.checkedAt)} WAT</dd></dl>}
    </section>
    <WorkspaceTool kind="incident"/>
  </>;
}
