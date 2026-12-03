"use client";

import {useEffect,useState} from "react";
import {buildBazIdSignInUrl} from "@bazaara/bazid-client";
import {ShoppingHeader} from "../../../components/shopping-header";
import {formatMoney} from "../../../lib/shopping";

const api = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000";
const base = api+"/v1/shopping/checkout-recovery";
type RequestQuote={id:string;expiresAt:string;currency:string;amountMinor:string;deliveryMinor:string;deliveryMode:string;
  address:{fullName?:string;street?:string;building?:string;district?:string;city?:string;region?:string};
  items:Array<{id:string;product:string;variant:string;quantity:number;lineMinor:string}>};
type Confirmation={code:string;token:string;expiresAt:string};
async function request<T>(path="",method="GET",payload?:object):Promise<T> {
  const response=await fetch(base+path,{method,credentials:"include",cache:"no-store",
    ...(payload?{headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)}:{}),signal:AbortSignal.timeout(10000)});
  if (response.status===401) throw new Error("SIGN_IN_REQUIRED");
  const body=await response.json();
  if (!response.ok) throw new Error(body?.error?.message??"Shopping checkout recovery is unavailable.");
  return body as T;
}
export default function RecoveryPage() {
  const [quotes,setQuotes]=useState<RequestQuote[]|null>(null);
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState("");
  const [active,setActive]=useState("");
  const [confirmation,setConfirmation]=useState<Confirmation|null>(null);
  const [code,setCode]=useState("");
  async function load(){
    setBusy(true);setError("");
    try {setQuotes((await request<{requests:RequestQuote[]}>()).requests);}
    catch(cause){setError(cause instanceof Error?cause.message:"Could not open Checkout Recovery.");}
    finally{setBusy(false);}
  }
  useEffect(()=>{void load();},[]);
  async function change(action:"code"|"approve"|"decline",id:string) {
    setBusy(true);setError("");
    try {
      if(action==="code"){
        const next=await request<Confirmation>("/"+id+"/code","POST",{});
        setActive(id);setConfirmation(next);setCode("");
      } else if(action==="approve" && confirmation && active===id){
        const result=await request<{orderId:string}>("/"+id+"/approve","POST",{code,token:confirmation.token});
        window.location.assign("/orders/"+encodeURIComponent(result.orderId));
      } else if(action==="decline"){
        await request("/"+id+"/decline","POST",{});
        setConfirmation(null);setCode("");setActive("");
        await load();
      }
    }catch(cause){setError(cause instanceof Error?cause.message:"Could not process this request.");}
    finally{setBusy(false);}
  }
  return <><ShoppingHeader/><main style={{width:"min(680px, calc(100% - 32px))",margin:"32px auto",display:"grid",gap:16}}>
    <h1>Checkout Recovery</h1>
    {error==="SIGN_IN_REQUIRED" ? <a href={buildBazIdSignInUrl({bazIdBaseUrl:process.env.NEXT_PUBLIC_BAZID_BASE_URL??"http://localhost:3004",returnTo:window.location.href})}>Sign in with BazID</a>
      : error && <p role="alert">{error}</p>}
    {busy && !quotes && <p role="status">Checking for approval requests…</p>}
    {!busy && !error && quotes?.length===0 && <p>No checkout requests are waiting for approval.</p>}
    <button type="button" disabled={busy} onClick={()=>void load()} style={{justifySelf:"start"}}>Refresh</button>
    {quotes?.map(order=><article key={order.id} style={{padding:16,border:"1px solid #667da5",borderRadius:14,display:"grid",gap:12}}>
      <h2>Review your order</h2>
      <ul>{order.items.map(item=><li key={item.id}>{item.quantity} × {item.product} · {item.variant} · {formatMoney(Number(item.lineMinor),order.currency)}</li>)}</ul>
      <p>{order.deliveryMode==="PICKUP"?"Collection":"Delivery"} · {[order.address?.fullName,order.address?.building,order.address?.street,order.address?.district,order.address?.city,order.address?.region].filter(Boolean).join(", ")}</p>
      <p>Delivery {formatMoney(Number(order.deliveryMinor),order.currency)}</p>
      <strong>Wallet total {formatMoney(Number(order.amountMinor),order.currency)}</strong>
      {confirmation && active===order.id && <form onSubmit={event=>{event.preventDefault();void change("approve",order.id);}} style={{display:"grid",gap:8}}>
        <p>Your one-time code is <strong>{confirmation.code}</strong>. Enter it here to approve this exact amount.</p>
        <label>Confirmation code <input type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} autoComplete="off" required value={code} onChange={event=>setCode(event.target.value)}/></label>
        <p>Keep this code private.</p>
        <button disabled={busy || code.length!==4} type="submit">Approve Wallet payment</button>
      </form>}
      <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
        <button type="button" disabled={busy} onClick={()=>void change("code",order.id)}>{active===order.id?"Get a new code":"Get confirmation code"}</button>
        <button type="button" disabled={busy} onClick={()=>void change("decline",order.id)}>Decline</button>
      </div>
    </article>)}
  </main></>;
}
