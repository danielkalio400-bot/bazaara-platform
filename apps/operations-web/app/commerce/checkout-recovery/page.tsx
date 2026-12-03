"use client";

import Link from "next/link";
import {useEffect,useState} from "react";
import {createApiClient} from "../../../lib/operations-api";
import {useResource} from "../../../../../packages/management-console/src/client";
import {money,OpsShell} from "../../components/OpsShell";

const api=createApiClient({baseUrl:"http://operations.invalid"});
const path="/v1/operations/shopping/checkout-recovery";
type Row={id:string; customer:string|null; currency:string; amountMinor:string; updatedAt:string};
type Checkout=Row & {status:string; eligible:boolean; recovery:{status:string;orderId:string|null;expiresAt:string}|null};
type Failed=Row & {orderNumber:string};
type LinkedCase={id:string;reference:string;subject:string;order?:{id:string;orderNumber:string};messages?:Array<{
  id:string;kind:string;body:string;
}>};
type Queue={checkouts:Checkout[];failedPayments:Failed[]};
const formatTime=new Intl.DateTimeFormat("en-NG",{timeZone:"Africa/Lagos",dateStyle:"medium",timeStyle:"short"});

export default function CheckoutRecovery() {
  const [queue,setQueue]=useState<Queue|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [tab,setTab]=useState<"checkout"|"failedPayment">("checkout");
  const [selected,setSelected]=useState("");
  const [reason,setReason]=useState("");
  const [phone,setPhone]=useState<string|null>(null);
  const [busy,setBusy]=useState(false);
  const rows=tab==="checkout"?queue?.checkouts:queue?.failedPayments;
  const current=rows?.find(row=>row.id===selected);
  const checkout=current&&"eligible" in current?current:null;
  const order=current&&"orderNumber" in current?current:null;
  const conversations=useResource<{cases:LinkedCase[]}>(order?'cases?appId=shopping&limit=25&q='+encodeURIComponent(order.orderNumber):null);
  const linked=order?conversations.data?.cases.filter(item=>item.order?.id===order.id):undefined;
  const pending=checkout?.recovery?.status==="PENDING" && Date.parse(checkout.recovery.expiresAt??"")>Date.now();
  const status=checkout?.recovery?.status==="APPROVED"?"Paid from Wallet":pending?"Awaiting buyer approval":
    checkout?.eligible?"Eligible for Wallet approval":checkout?checkout.status.replaceAll("_"," ").toLowerCase():"Payment failed";

  async function load() {
    setLoading(true);setError("");
    try {setQueue(await api.get<Queue>(path));}
    catch(cause){setError(cause instanceof Error?cause.message:"Recovery queue unavailable."); setQueue(null);}
    finally{setLoading(false);}
  }
  useEffect(()=>{void load();},[]);
  function open(id:string){
    setSelected(id);setReason("");setNotice("");setPhone(null);
  }
  async function request(id:string) {
    setBusy(true);setError("");setNotice("");
    try {await api.post(path+"/request",{id}); setNotice("Approval sent to the buyer in Shopping."); await load();}
    catch(cause){setError(cause instanceof Error?cause.message:"Could not send approval.");}
    finally{setBusy(false);}
  }
  async function contact() {
    setBusy(true);setError("");setPhone(null);
    try {
      const result=await api.post<{phone:string|null}>(path+"/contact",{id:selected,kind:tab,reason});
      setPhone(result.phone);
      if (!result.phone) setNotice("The buyer has no verified phone number on file.");
    }catch(cause){setError(cause instanceof Error?cause.message:"Could not open contact.");}
    finally{setBusy(false);}
  }

  return <OpsShell active="/commerce/checkout-recovery">
    <main className="ops-reset-main ops-checkout-desk">
      <header className="ops-desk-standard-heading">
        <div><h1>Checkout recovery</h1><p>Follow up on incomplete Shopping checkouts and failed payments from the last 30 days.</p></div>
        <button className="ops-button secondary" type="button" onClick={()=>void load()} disabled={loading||busy}>Refresh</button>
      </header>
      <div className="ops-support-counts" aria-label="Recovery views">
        <button type="button" disabled={busy} aria-pressed={tab==="checkout"} onClick={()=>{setTab("checkout");open("");}}>Incomplete checkouts {queue&&<b>{queue.checkouts.length}</b>}</button>
        <button type="button" disabled={busy} aria-pressed={tab==="failedPayment"} onClick={()=>{setTab("failedPayment");open("");}}>Failed payments {queue&&<b>{queue.failedPayments.length}</b>}</button>
      </div>
      {loading&&<p role="status">Loading checkout activity…</p>}
      {error&&<p role="alert">{error}</p>}
      {notice&&<p role="status">{notice}</p>}
      <div className="work-layout ops-desk-split ops-checkout-grid">
        <section className="ops-panel">
          <h2>Recovery queue</h2>
          {rows?.map(row=>{
            const reference="orderNumber" in row?row.orderNumber:row.id;
            return <button type="button" key={row.id} className={'case-row '+(selected===row.id?'selected':'')}
              aria-pressed={selected===row.id} disabled={busy} onClick={()=>open(row.id)}>
              <span><strong>{reference}</strong><small>{row.customer??"Buyer"} · {formatTime.format(new Date(row.updatedAt))} WAT</small></span>
              <span>{money(Number(row.amountMinor),row.currency)}</span>
            </button>;
          })}
          {!loading&&rows?.length===0&&<p>No checkout activity in this queue.</p>}
        </section>
        <section className="ops-panel">
          <h2>Customer conversation</h2>
          {conversations.loading&&order&&<p role="status">Loading linked conversations…</p>}
          {conversations.error&&order&&<p role="alert">Could not load linked conversations. <button type="button" onClick={conversations.refresh}>Retry</button></p>}
          {linked?.map(item=><article className="ops-checkout-conversation" key={item.id}>
            <small>{item.reference}</small><h3>{item.subject}</h3>
            {item.messages?.filter(message=>message.kind==="CUSTOMER"||message.kind==="STAFF"||message.kind==="AI").slice(-3).map(message=>
              <div key={message.id}><small>{message.kind==="CUSTOMER"?"Buyer":"Bazaara Support"}</small><p>{message.body}</p></div>)}
            <Link className="ops-desk-panel-link" href={"/support?caseId="+encodeURIComponent(item.id)}>Open full conversation →</Link>
          </article>)}
          {order&&linked?.length===0&&<p>This order has no linked support cases.</p>}
          {checkout&&<p>Conversations can be linked once there’s a Shopping order.</p>}
          {!current&&<p>Select a record to see its linked support conversation, when available.</p>}
          <Link className="ops-desk-panel-link" href="/support?appId=shopping">Open Shopping support inbox →</Link>
        </section>
        <section className="ops-panel">
          <h2>Checkout details</h2>
          {current?<div className="ops-checkout-detail">
            <span className="ops-v31-soft-chip">{status}</span>
            <strong>{money(Number(current.amountMinor),current.currency)}</strong>
            <p>{current.customer??"Buyer"}</p>
            {checkout?.recovery?.status==="APPROVED"&&checkout.recovery.orderId&&<p>Order {checkout.recovery.orderId}</p>}
            {checkout?.eligible&&<button className="ops-button" type="button" disabled={busy} onClick={()=>void request(current.id)}>Request Wallet approval</button>}
            <p>The buyer approves any Wallet payment in Shopping.</p>
            <details className="ops-support-details">
              <summary>Contact buyer</summary>
              <form onSubmit={event=>{event.preventDefault();void contact();}}>
                <label className="ops-desk-note">Reason for opening contact <input minLength={3} maxLength={300} required value={reason} onChange={event=>setReason(event.target.value)}/></label>
                <button className="ops-button secondary" disabled={busy} type="submit">Show verified phone</button>
              </form>
              {phone&&<p><a href={"tel:"+phone}>{phone}</a></p>}
            </details>
          </div>:<p>Select a checkout or failed payment to see its details.</p>}
        </section>
      </div>
    </main>
  </OpsShell>;
}
