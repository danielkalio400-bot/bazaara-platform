"use client";
import { useEffect,useState } from "react";
import { BusinessHeader } from "../components/BusinessHeader";
import { businessRequest,useBusinessOrganizations } from "../lib/business";
/* BAZAARA_PLATFORM_SYNC_EFFECTS_V1 */
import {useSyncEffect,useSyncGuard} from "../../../../packages/platform-sync/src/react";

export default function Customers(){
const __bzEffectGuard0=useSyncGuard();
const b=useBusinessOrganizations();const[data,setData]=useState<{customers:Array<any>}>({customers:[]});useSyncEffect(()=>{
const __bzEffectCurrent0=__bzEffectGuard0();
if(b.organizationId)businessRequest<{customers:Array<any>}>(`/v1/business/advanced/organizations/${b.organizationId}/customers`).then(setData).catch(()=>((value:Parameters<typeof setData>[0])=>__bzEffectCurrent0()?setData(value):undefined)({customers:[]}))},[b.organizationId],["business","commerce.orders","commerce.catalog","food.orders","food.catalog","wallet","support"],{});return <div className="business-control-shell"><BusinessHeader organization={b.organization} organizations={b.organizations} organizationId={b.organizationId} setOrganizationId={b.setOrganizationId} active="customers"/><main className="business-control-main"><section className="business-page-heading"><span className="business-kicker">CUSTOMERS</span><h1>Customer activity.</h1><p>Only organization-scoped customer activity derived from completed commerce records.</p></section><section className="business-panel">{data.customers.map(c=><div className="business-activity-row" key={c.userId}><span className="business-activity-vertical">{c.orderCount}</span><div><strong>{c.displayName}</strong><small>{new Date(c.lastOrderAt).toLocaleString()}</small></div><strong>{new Intl.NumberFormat("en-NG",{style:"currency",currency:"NGN",maximumFractionDigits:0}).format(c.totalMinor/100)}</strong></div>)}</section></main></div>}
