"use client";
import Link from "next/link";
import { useEffect,useState } from "react";
import { ApiError } from "@bazaara/api-client";
import { buildBazIdSignInUrl } from "@bazaara/bazid-client";
import { BAZID_BASE,foodApi,money } from "../lib/food-api";
/* BAZAARA_PLATFORM_SYNC_EFFECTS_V1 */
import {useSyncEffect,useSyncGuard} from "../../../packages/platform-sync/src/react";

type Preview={shareToken:string;restaurant:{slug:string;name:string;heroImageUrl:string|null;etaMinutes:{min:number;max:number}};spendingLimitMinor:number|null;expiresAt:string;memberCount:number};
export function FoodGroupJoinClient({token}:{token:string}){
const __bzEffectGuard0=useSyncGuard();
const[p,setP]=useState<Preview|null>(null);const[name,setName]=useState("");const[joined,setJoined]=useState(false);const[error,setError]=useState("");const[busy,setBusy]=useState(false);useSyncEffect(()=>{
const __bzEffectCurrent0=__bzEffectGuard0();
void foodApi.get<{group:Preview}>(`/v1/food/group-orders/${encodeURIComponent(token)}`,{cache:"no-store"}).then(r=>((value:Parameters<typeof setP>[0])=>__bzEffectCurrent0()?setP(value):undefined)(r.group)).catch(e=>((value:Parameters<typeof setError>[0])=>__bzEffectCurrent0()?setError(value):undefined)(e instanceof Error?e.message:"This group order is unavailable"));},[token],["account","food.orders","food.catalog","wallet","notifications","support"],{...({}),onAccessLost:()=>{__bzEffectGuard0();setP(null);setJoined(false);}});async function join(){if(!name.trim())return;setBusy(true);setError("");try{await foodApi.post(`/v1/food/group-orders/join/${encodeURIComponent(token)}`,{displayName:name.trim()});setJoined(true);}catch(cause){if(cause instanceof ApiError&&cause.status===401){window.location.href=buildBazIdSignInUrl({bazIdBaseUrl:BAZID_BASE,returnTo:window.location.href});return;}setError(cause instanceof Error?cause.message:"Could not join group");}finally{setBusy(false)}}if(!p)return <div className="food-loading">{error||"Loading group order…"}</div>;return <section className="group-join-card">{p.restaurant.heroImageUrl?<img src={p.restaurant.heroImageUrl} alt=""/>:null}<span>SHARED FOOD ORDER</span><h1>Join {p.restaurant.name}</h1><p>{p.memberCount} {p.memberCount===1?"person":"people"} joined · {p.restaurant.etaMinutes.min}–{p.restaurant.etaMinutes.max} min · {p.spendingLimitMinor==null?"no host cap":`${money(p.spendingLimitMinor)} host cap`}</p>{joined?<div className="group-joined"><h2>You’re in.</h2><p>Add dishes to your own basket. The host will combine everyone’s active basket at checkout.</p><Link className="food-primary" href={`/restaurants/${p.restaurant.slug}`}>Choose dishes</Link></div>:<div className="group-join-form"><label>Display name<input value={name} onChange={e=>setName(e.target.value)} maxLength={80} autoComplete="name" placeholder="How the host will see you"/></label><button className="food-primary" disabled={busy||!name.trim()} onClick={()=>void join()}>{busy?"Joining…":"Join group order"}</button></div>}{error?<p className="food-error" role="alert">{error}</p>:null}<small>Link expires {new Date(p.expiresAt).toLocaleString()}.</small></section>}

/* BAZAARA_PLATFORM_SYNC_ACCESS_V1 */
