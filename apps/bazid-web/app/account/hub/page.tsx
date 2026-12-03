// BAZID_BCLOUD_BULK01. Scoped BazID account hub: real identity, sessions, cloud quota, objects and security events.
"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import styles from "./hub.module.css";
/* BAZAARA_PLATFORM_SYNC_LOADERS_V1 */
import {useSyncGuard, useSyncReload} from "../../../../../packages/platform-sync/src/react";



type User = {id:string;displayName:string|null;verificationLevel:string;emails:Array<{email:string;verifiedAt:string|null;isPrimary:boolean}>};
type Session = {id:string;current:boolean;deviceLabel:string|null;userAgent:string|null;lastSeenAt:string};
type Quota = {quotaBytes:string;usedBytes:string;reservedBytes:string;availableBytes:string};
type Cloud = {eligible:boolean; tier:string|null; storageConfigured:boolean;summary:Quota|null};
type Stored = {id:string;fileName:string;category:string;contentType:string;sizeBytes:string;createdAt:string};
type Event = {id:string;kind:string;createdAt:string;success:boolean};
type Section="overview"|"cloud"|"mail"|"security"|"devices"|"activity"|"privacy";
const sections: Array<[Section,string,string]> = [
  ["overview","Overview","⌂"],["cloud","Recovery & BCloud","☁"],["mail","BMail","✉"],
  ["security","Security","⬡"],["devices","Devices","▣"],["activity","Security activity","◷"],["privacy","Privacy & data","♙"],
];
function appUrl(value:string|undefined){try{if(!value)return null;const x=new URL(value);const local=["localhost","127.0.0.1","[::1]"].includes(x.hostname);return x.username||x.password||!(x.protocol==="https:"||(local&&x.protocol==="http:"))?null:x.toString();}catch{return null;}}
const bmailUrl=appUrl(process.env.NEXT_PUBLIC_BMAIL_BASE_URL);
const bcloudUrl=appUrl(process.env.NEXT_PUBLIC_BCLOUD_BASE_URL);
async function getJSON<T>(url:string,init?:RequestInit):Promise<T>{
  const r=await fetch(url,{credentials:"include",cache:"no-store",...init});
  const value=await r.json().catch(()=>null);
  if(!r.ok)throw new Error(value?.error?.message||value?.message||`Request failed (${r.status})`);
  return value as T;
}
function formatBytes(value:string|undefined){const n=Number(value||0);if(n>=1073741824)return `${(n/1073741824).toFixed(2)} GiB`;if(n>=1048576)return `${(n/1048576).toFixed(1)} MiB`;return `${(n/1024).toFixed(1)} KiB`;}
function dateText(s:string){const d=new Date(s);return Number.isFinite(d.getTime())?d.toLocaleString():"Unknown";}
function statusLabel(v:string){return v.replace(/\./g," · ").replace(/_/g," ");}

export default function BazIDAccountHub(){
const __bzSyncGuard0=useSyncGuard();
useSyncReload(()=>refresh(),["account"],{...({}),onAccessLost:()=>{__bzSyncGuard0();setUser(null);setCloud(null);setObjects([]);setSessions([]);setEvents([]);setLoading(true);setError('Your access changed. Sign in again or contact an authorized administrator.');setNotice("");}});

 const [active,setActive]=useState<Section>("overview");
 const [user,setUser]=useState<User|null>(null);
 const [cloud,setCloud]=useState<Cloud|null>(null);
 const [objects,setObjects]=useState<Stored[]>([]);
 const [sessions,setSessions]=useState<Session[]>([]);
 const [events,setEvents]=useState<Event[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [busy,setBusy]=useState("");
 const fileInput=useRef<HTMLInputElement>(null);
 const refresh=useCallback(async()=>{
const __bzSyncCurrent0=__bzSyncGuard0();

   ((value:Parameters<typeof setError>[0])=>__bzSyncCurrent0()?setError(value):undefined)("");
   const [identity,quota,signed,activity,files]=await Promise.allSettled([
     getJSON<{user:User}>("/api/native-bazid/me"),getJSON<Cloud>("/api/native-bazid/bcloud/me"),
     getJSON<{sessions:Session[]}>("/api/native-bazid/sessions"),
     getJSON<{events:Event[]}>("/api/native-bazid/activity"),
     getJSON<{objects:Stored[]}>("/api/native-bazid/bcloud/objects"),
   ]);
   if(identity.status==="rejected")throw identity.reason;
   ((value:Parameters<typeof setUser>[0])=>__bzSyncCurrent0()?setUser(value):undefined)(identity.value.user);
   if(quota.status==="fulfilled")((value:Parameters<typeof setCloud>[0])=>__bzSyncCurrent0()?setCloud(value):undefined)(quota.value);else ((value:Parameters<typeof setError>[0])=>__bzSyncCurrent0()?setError(value):undefined)("BCloud service is not ready. Check database migration and API.");
   if(signed.status==="fulfilled")((value:Parameters<typeof setSessions>[0])=>__bzSyncCurrent0()?setSessions(value):undefined)(signed.value.sessions);
   if(activity.status==="fulfilled")((value:Parameters<typeof setEvents>[0])=>__bzSyncCurrent0()?setEvents(value):undefined)(activity.value.events);
   if(files.status==="fulfilled")((value:Parameters<typeof setObjects>[0])=>__bzSyncCurrent0()?setObjects(value):undefined)(files.value.objects);
 },[]);
 useEffect(()=>{let alive=true;void refresh().catch(e=>{if(alive)setError(e instanceof Error?e.message:"Account unavailable");}).finally(()=>{if(alive)setLoading(false);});return()=>{alive=false;};},[refresh]);
 const primary=user?.emails.find(x=>x.isPrimary)||user?.emails[0];
 const pct=cloud?.summary?Math.min(100,Math.round(Number(cloud.summary.usedBytes)/Math.max(1,Number(cloud.summary.quotaBytes))*100)):0;
 const current=sessions.find(s=>s.current);
 async function uploadFile(file:File){
  if(file.size>50*1024*1024){setError("First release supports files up to 50 MiB. Multipart upload is a later phase.");return;}
  setBusy("upload");setError("");setNotice("");
  try{
   const intent=await getJSON<{uploadId:string;uploadUrl:string;headers:Record<string,string>}>("/api/native-bazid/bcloud/upload-intents",{
      method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({fileName:file.name,sizeBytes:file.size,
      contentType:file.type||"application/octet-stream",category:"FILE"})});
   const sent=await fetch(intent.uploadUrl,{method:"PUT",headers:intent.headers,body:file});
   if(!sent.ok)throw new Error(`Storage upload failed (${sent.status}). Check bucket CORS configuration.`);
   await getJSON(`/api/native-bazid/bcloud/uploads/${encodeURIComponent(intent.uploadId)}/complete`,{method:"POST"});
   setNotice(`${file.name} uploaded successfully.`);await refresh();
  }catch(e){setError(e instanceof Error?e.message:"Upload failed");}
  finally{setBusy("");if(fileInput.current)fileInput.current.value="";}
 }
 async function download(id:string){setBusy(id);setError("");try{
  const data=await getJSON<{url:string}>(`/api/native-bazid/bcloud/objects/${encodeURIComponent(id)}/download`);
  window.location.assign(data.url);
 }catch(e){setError(e instanceof Error?e.message:"Download failed");}finally{setBusy("");}}
 async function remove(id:string){if(!window.confirm("Permanently delete this BCloud file?"))return;setBusy(id);setError("");try{
  await getJSON(`/api/native-bazid/bcloud/objects/${encodeURIComponent(id)}`,{method:"DELETE"});
  setNotice("File deleted.");await refresh();
 }catch(e){setError(e instanceof Error?e.message:"Delete failed");}finally{setBusy("");}}
 async function revoke(id:string){if(!window.confirm("Sign this device out of BazID?"))return;setBusy(id);setError("");try{
  await getJSON(`/api/native-bazid/sessions/${encodeURIComponent(id)}`,{method:"DELETE"});
  setNotice("Session revoked.");await refresh();
 }catch(e){setError(e instanceof Error?e.message:"Could not revoke session");}finally{setBusy("");}}
 return <div className={styles.shell}>
  <aside className={styles.sidebar}>
   <Link href="/account" className={styles.brand}><span className={styles.logo}>◉</span> BAZAARA <small>BazID 3.0</small></Link>
   <nav aria-label="Account navigation" className={styles.nav}>{sections.map(([key,name,icon])=><button key={key} type="button" className={active===key?styles.selected:styles.navItem} onClick={()=>setActive(key)}><span aria-hidden="true">{icon}</span>{name}</button>)}</nav>
   <div className={styles.sidebarFoot}>One account across Bazaara.<Link href="/account">Existing account settings ↗</Link></div>
  </aside>
  <div className={styles.mainFrame}>
    <header className={styles.topbar}><div className={styles.headerBrand}>BAZAARA <span>ACCOUNT</span></div><div className={styles.avatar} aria-label="Account avatar">{(user?.displayName||"B").slice(0,1).toUpperCase()}</div></header>
    <main className={styles.content}>
     {loading?<div className={styles.card}>Loading your BazID account…</div>:!user?<div className={styles.card}><h1>Sign in to BazID</h1><p>Sign in to view your account and BCloud services.</p><Link className={styles.primary} href="/bazid/sign-in?returnTo=%2Faccount%2Fhub">Sign in</Link></div>:<>
       {error?<div className={styles.error} role="alert">{error}</div>:null}
       {notice?<div className={styles.success} role="status">{notice}</div>:null}
       {active==="overview"&&<>
        <div className={styles.heading}><div><h1>Your <span>Bazaara Account</span></h1><p>Identity · Privacy · Security · Connected apps</p></div><div className={styles.userChip}><span className={styles.avatarLarge}>{(user.displayName||"B").slice(0,1).toUpperCase()}</span><div><strong>{user.displayName||"Your BazID"}</strong><small>{primary?.email||"No email"}</small><small>{primary?.verifiedAt?"✓ Email verified":"Email verification required"}</small></div><Link href="/account">Edit profile</Link></div></div>
        <div className={styles.twoCols}>
         <section className={styles.heroCard}><div className={styles.cardHeading}><span className={styles.bigIcon}>✉</span><div><h2>BMail</h2><p>Your Bazaara mailbox</p></div><span className={styles.pill}>Integration</span></div><div className={styles.item}><strong>Account email</strong><span>{primary?.email||"Not set"}</span></div><div className={styles.item}><strong>Mailbox provisioning</strong><span>Managed by BMail, not BazID</span></div>{bmailUrl?<a className={styles.primary} href={bmailUrl}>Open BMail ↗</a>:<button className={styles.primary} onClick={()=>setActive("mail")}>BMail details →</button>}</section>
         <section className={styles.heroCard}><div className={styles.cardHeading}><span className={styles.bigIcon}>☁</span><div><h2>BCloud</h2><p>Your files, backed up and in sync</p></div><span className={styles.pill}>{cloud?.storageConfigured?"Storage configured":"Storage setup needed"}</span></div><div className={styles.item}><strong>Storage quota</strong><span>{cloud?.summary?`${formatBytes(cloud.summary.usedBytes)} of ${formatBytes(cloud.summary.quotaBytes)}`:"Verification required"}</span></div><div className={styles.bar}><span style={{width:`${pct}%`}}/></div><div className={styles.item}><strong>Available</strong><span>{formatBytes(cloud?.summary?.availableBytes)}</span></div><button className={styles.primary} onClick={()=>setActive("cloud")}>Manage BCloud →</button></section>
        </div>
        <div className={styles.stats}>{[
         ["Account verification",primary?.verifiedAt?"Email verified":"Not verified","⬡"],
         ["BazID sessions",`${sessions.length} device session(s)`,"▣"],
         ["Cloud objects",`${objects.length} visible file(s)`,"☁"],
         ["Security events",`${events.length} recent event(s)`,"◷"],
        ].map(([k,v,ic])=><div key={k} className={styles.card}><span className={styles.statIcon}>{ic}</span><strong>{k}</strong><p>{v}</p></div>)}</div>
        <section className={styles.card}><h2>Quick access</h2><div className={styles.quick}>{[["☁","BCloud","cloud"],["✉","BMail","mail"],["⬡","Security","security"],["▣","Devices","devices"]].map(([i,n,v])=><button key={n} className={styles.quickTile} onClick={()=>setActive(v as Section)}><span>{i}</span>{n}</button>)}</div></section>
       </>}
       {active==="cloud"&&<><div className={styles.heading}><div><h1>Recovery & <span>BCloud</span></h1><p>Private files, storage quotas and account recovery</p></div></div>
        <section className={styles.heroCard}><div className={styles.cardHeading}><span className={styles.bigIcon}>☁</span><div><h2>BCloud Free</h2><p>5 GiB shared storage included with verified BazID</p></div></div>
         {cloud?.summary?<><div className={styles.quotaNumbers}><strong>{formatBytes(cloud.summary.usedBytes)} used</strong><span>{formatBytes(cloud.summary.quotaBytes)} total</span></div><div className={styles.bar}><span style={{width:`${pct}%`}}/></div><p>Available: {formatBytes(cloud.summary.availableBytes)} · Uploads reserved: {formatBytes(cloud.summary.reservedBytes)}</p></>:<p>Verify your email to activate the BCloud free plan.</p>}
         <p>{cloud?.storageConfigured?"S3-compatible object storage is configured.":"Connect private S3-compatible storage in the server environment to enable uploads."}</p>
         <div className={styles.actions}><button className={styles.primary} disabled={!cloud?.eligible||!cloud?.storageConfigured||busy!==""} onClick={()=>fileInput.current?.click()}>{busy==="upload"?"Uploading…":"Upload a file"}</button><input ref={fileInput} type="file" hidden onChange={e=>{const f=e.target.files?.[0];if(f)void uploadFile(f);}}/><button className={styles.secondary} onClick={()=>void refresh()}>Refresh storage</button>{bcloudUrl&&<a className={styles.secondary} href={bcloudUrl}>Open BCloud app ↗</a>}</div>
        </section>
        <section className={styles.card}><h2>Your cloud files</h2><p>Single-file uploads up to 50 MiB are supported in this implementation.</p>{objects.length?objects.map(o=><div className={styles.fileRow} key={o.id}><span className={styles.fileIcon}>▤</span><div><strong>{o.fileName}</strong><small>{o.category} · {formatBytes(o.sizeBytes)} · {dateText(o.createdAt)}</small></div><button disabled={!!busy} onClick={()=>void download(o.id)}>Download</button><button className={styles.dangerText} disabled={!!busy} onClick={()=>void remove(o.id)}>Delete</button></div>):<p>No files uploaded to this BazID account.</p>}</section>
        <div className={styles.twoCols}><section className={styles.card}><h2>Recovery methods</h2><p>Account password, verified recovery channels and session control are managed by BazID.</p><Link className={styles.secondary} href="/account">Manage BazID security ↗</Link></section><section className={styles.card}><h2>Device backup & sync</h2><p>Automated device backups and end-to-end encrypted restores require separate device-side clients and key management.</p><span className={styles.pill}>Not enabled yet</span></section></div>
       </>}
       {active==="mail"&&<><div className={styles.heading}><div><h1>BMail <span>Integration</span></h1><p>Mailbox, aliases, email verification and account recovery</p></div></div><section className={styles.heroCard}><div className={styles.cardHeading}><span className={styles.bigIcon}>✉</span><div><h2>BMail and BazID</h2><p>One identity, separate mail-service authorization</p></div></div><div className={styles.item}><strong>Verified account contact</strong><span>{primary?.email||"Not configured"}</span></div><div className={styles.item}><strong>Mailbox address</strong><span>Assigned and verified by BMail</span></div><div className={styles.item}><strong>Mailbox connection</strong><span>{bmailUrl?"BMail URL configured":"Service URL not configured"}</span></div>{bmailUrl?<a className={styles.primary} href={bmailUrl}>Open BMail ↗</a>:<p>Set NEXT_PUBLIC_BMAIL_BASE_URL to enable the link. An app URL does not prove SSO or mailbox provisioning.</p>}</section><div className={styles.twoCols}><section className={styles.card}><h2>Email recovery</h2><p>Use an independently verified recovery address so losing BMail access does not permanently block BazID recovery.</p></section><section className={styles.card}><h2>Cloud mail storage</h2><p>Shared BCloud quota accounting for BMail content requires BMail to report usage through a service-to-service API.</p><span className={styles.pill}>Integration pending</span></section></div></>}
       {active==="security"&&<><div className={styles.heading}><div><h1>Account <span>Security</span></h1><p>Credentials, password management and device trust</p></div></div><div className={styles.twoCols}><section className={styles.card}><h2>Password and account protection</h2><p>Change your password or sign out other devices in existing BazID settings.</p><Link className={styles.primary} href="/account">Manage security ↗</Link></section><section className={styles.card}><h2>Passkeys & MFA</h2><p>Passkey enrollment, TOTP authentication and recovery codes require backend credential storage and challenge verification.</p><span className={styles.pill}>Implementation pending</span></section></div></>}
       {active==="devices"&&<><div className={styles.heading}><div><h1>Your <span>Devices</span></h1><p>Review and end active BazID sessions</p></div></div><section className={styles.card}>{sessions.length?sessions.map(s=><div key={s.id} className={styles.fileRow}><span className={styles.fileIcon}>▣</span><div><strong>{s.deviceLabel||(/Mobile|Android|iPhone/i.test(s.userAgent||"")?"Mobile browser":"Desktop browser")}{s.current?" · This session":""}</strong><small>{dateText(s.lastSeenAt)}</small></div>{!s.current&&<button disabled={!!busy} onClick={()=>void revoke(s.id)}>Sign out</button>}</div>):<p>No session records available.</p>}</section></>}
       {active==="activity"&&<><div className={styles.heading}><div><h1>Security <span>Activity</span></h1><p>Recent authentication and account actions</p></div></div><section className={styles.card}>{events.length?events.map(e=><div key={e.id} className={styles.fileRow}><span className={styles.fileIcon}>{e.success?"◷":"!"}</span><div><strong>{statusLabel(e.kind)}</strong><small>{dateText(e.createdAt)}</small></div><span className={styles.pill}>{e.success?"Recorded":"Unsuccessful"}</span></div>):<p>No recent security events returned.</p>}</section></>}
       {active==="privacy"&&<><div className={styles.heading}><div><h1>Privacy <span>& Data</span></h1><p>Data requests, access settings and account rights</p></div></div><section className={styles.card}><h2>Manage privacy requests</h2><p>Your existing BazID account settings provide export and deletion request workflows.</p><Link className={styles.primary} href="/account">Go to privacy center ↗</Link></section></>}
     </>}
     <footer className={styles.footer}>BazID 3.0 · Bazaara account services · Live data is shown only when returned by configured APIs.</footer>
    </main>
  </div>
 </div>;
}

/* BAZAARA_PLATFORM_SYNC_ACCESS_V1 */
