"use client";

import {useState} from "react";
import {useResource,useLink} from "../../../packages/management-console/src/client";
import {adminBrandStyle} from "./AdminOverview";

const labels:Record<string,string>={shopping:"Shopping",grocery:"Grocery",food:"Food",drive:"Drive",logistics:"Logistics",wallet:"Wallet"};
const formatDate = (value:string)=>new Intl.DateTimeFormat("en-NG",{dateStyle:"medium",timeZone:"Africa/Lagos"}).format(new Date(value));
function currency(minor:string|bigint) {
  const value=BigInt(minor);
  const amount=value<0n?-value:value;
  return (value<0n?"−":"")+"₦"+(amount/100n).toLocaleString("en-NG")+"."+String(amount%100n).padStart(2,"0");
}
type Service = {appId:string;orders:number;grossMinor:string};
type AnalyticsData={services:Service[];trend:Array<{from:string;to:string;services:Service[]}>;newUsers:number;since:string;end:string};

export function exportAdminCsv(name:string,rows:Array<Array<unknown>>) {
  const csv = rows.map(row=>row.map(cell=>{
    let value=String(cell ?? "");
    if(/^[\s\x00-\x1f]*[=+\-@]/.test(value)) value="'"+value;
    return '"'+value.replaceAll('"','""')+'"';
  }).join(",")).join("\r\n");
  const href=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
  const link=document.createElement("a");
  link.href=href;link.download=name;link.click();
  setTimeout(()=>URL.revokeObjectURL(href),1000);
}
export function CompanyAnalytics() {
  const [days,setDays]=useState("30");
  const [service,setService]=useState("");
  const report=useResource<AnalyticsData>("admin/analytics?days="+days);
  const data=report.data;
  const filtered=(rows:Service[])=>rows.filter(row=>!service||row.appId===service);
  const gross=(rows:Service[])=>rows.reduce((total,row)=>total+BigInt(row.grossMinor),0n);
  const selected=filtered(data?.services ?? []);
  const series=(data?.trend ?? []).map(row=>({...row,value:gross(filtered(row.services))}));
  const max=series.reduce((best,row)=>row.value>best?row.value:best,1n);
  return <>
    <div className="toolbar">
      <label>Report period <select value={days} onChange={event=>setDays(event.target.value)}>{["7","30","90","365"].map(value=><option key={value} value={value}>{value} days</option>)}</select></label>
      <label>Application <select value={service} onChange={event=>setService(event.target.value)}><option value="">All commerce apps</option>{["shopping","grocery","food"].map(id=><option key={id} value={id}>{labels[id]}</option>)}</select></label>
      <button onClick={report.refresh}>Refresh</button>
      <button disabled={!data} onClick={()=>data&&exportAdminCsv("Bazaara-Company-Analytics.csv",[
        ["Service","Delivered orders","Gross minor (NGN)","From (UTC)","To (UTC)"],...selected.map(row=>[labels[row.appId],row.orders,row.grossMinor,data.since,data.end]),
      ])}>Export report</button>
    </div>
    {report.loading && <p role="status">Loading company analytics…</p>}
    {report.error && <p role="alert">{report.error}</p>}
    {data && <>
      <div className="metrics">{[[ "Commerce gross",currency(gross(selected)) ],["Fulfilled orders",selected.reduce((total,row)=>total+row.orders,0)],["New BazID accounts · platform",data.newUsers]].map(([label,value])=><article key={label} className="metric"><span>{label}</span><strong>{value}</strong></article>)}</div>
      <div className="admin-workspace-grid"><section className="panel"><h2>Commerce trend</h2>
        <ul className="admin-overview-bars">{series.map(row=><li key={row.from}><span>{formatDate(row.from)}</span>
          <meter min={0} max={100} value={Number(row.value*100n/max)} aria-label={formatDate(row.from)+" gross"}/><strong>{currency(row.value)}</strong>
        </li>)}</ul>
      </section>
      <section className="panel"><h2>Service breakdown</h2>
        <div className="table-scroll"><table><thead><tr><th>Service</th><th>Orders</th><th>Gross</th></tr></thead>
          <tbody>{selected.map(row=><tr key={row.appId}><th scope="row"><span className="admin-app-mark" style={adminBrandStyle(row.appId)} aria-hidden="true">●</span> {labels[row.appId]}</th><td>{row.orders}</td><td>{currency(row.grossMinor)}</td></tr>)}</tbody>
        </table></div>
      </section></div>
    </>}
  </>;
}

export function ServiceQueues() {
  const overview=useResource<{queues:Array<{appId:string;open:number}>;checkout:{abandoned:number;failedPayments:number}}>("admin/operations");
  const support=useLink("operations",3002,"/support");
  const commerce=useLink("operations",3002,"/commerce/checkout-recovery");
  return <div className="admin-workspace-grid">
    <section className="panel"><h2>Service queues</h2>{overview.loading && <p role="status">Loading service queues…</p>}
      {overview.error && <p role="alert">{overview.error} <button onClick={overview.refresh}>Retry</button></p>}
      {overview.data && <dl>{overview.data.queues.map(queue=><div key={queue.appId}><dt>{labels[queue.appId]}</dt><dd>{queue.open} open</dd></div>)}</dl>}
      {support && <a href={support}>Open Operations cases ↗</a>}
    </section>
    <section className="panel"><h2>Checkout recovery</h2><p>Shopping activity over the last 30 days.</p>
      {overview.data && <dl><dt>Abandoned or expired</dt><dd>{overview.data.checkout.abandoned}</dd><dt>Orders with failed payment</dt><dd>{overview.data.checkout.failedPayments}</dd></dl>}
      {commerce && <a href={commerce}>Open Checkout Recovery in Operations ↗</a>}
      <p><a href="/policies">Open checkout policies</a></p>
    </section>
  </div>;
}

export function CommissionPolicies() {
  const policy=useResource<{driveBps:number;logisticsBps:number;parcelBps:number}>("workspace/commissions");
  return <section className="panel"><h2>Commission policies</h2>
    {policy.loading && <p role="status">Loading commission rates…</p>}
    {policy.error && <p role="alert">{policy.error} <button onClick={policy.refresh}>Retry</button></p>}
    {policy.data && <dl><dt>Drive · standard trip</dt><dd>{policy.data.driveBps/100}%</dd><dt>Logistics · courier</dt><dd>{policy.data.logisticsBps/100}%</dd><dt>Parcel delivery</dt><dd>{policy.data.parcelBps/100}%</dd></dl>}
    <a href="/policies">Review policies</a>
  </section>;
}
