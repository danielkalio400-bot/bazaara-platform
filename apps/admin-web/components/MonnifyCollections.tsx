"use client";

import {useState} from "react";
import {consoleRequest,money,useResource} from "../../../packages/management-console/src/client";

type Collection = {
  id:string; kind:"commerce"|"food"|"funding";service:string;reference:string;providerReference:string|null;
  status:string;amountMinor:string;currency:string;
};
const path="finance/monnify-collections";
const terminal=new Set(["SUCCEEDED","COMPLETED","CAPTURED","REFUNDED","CANCELLED","PARTIALLY_REFUNDED"]);

export function MonnifyCollections() {
  const [search,setSearch]=useState("");
  const [filter,setFilter]=useState("");
  const [busy,setBusy]=useState("");
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const list=useResource<{configured:boolean;collections:Collection[]}>(path+"?q="+encodeURIComponent(filter));
  async function reconcile(row:Collection){
    setBusy(row.id);setMessage("");setError("");
    try {
      const result=await consoleRequest<{mismatch:boolean}>(path+"/"+row.kind+"/"+row.id+"/reconcile",{method:"POST",body:"{}"});
      setMessage(result.mismatch?"Monnify reported a different amount or currency. Review this payment.":"Provider check complete. The latest payment status appears below.");
      list.refresh();
    } catch(cause){setError(cause instanceof Error?cause.message:"Unable to check Monnify.");}
    finally{setBusy("");}
  }
  return <section className="panel" aria-labelledby="monnify-collections">
    <h2 id="monnify-collections">Monnify collections</h2>
    {list.data && <p role="status">{list.data.configured?"Monnify is configured":"Monnify configuration is pending"}</p>}
    <form className="toolbar" onSubmit={event=>{event.preventDefault();setFilter(search.trim());}}>
      <label>Payment reference <input type="search" value={search} maxLength={100} onChange={event=>setSearch(event.target.value)}/></label>
      <button type="submit">Search</button><button type="button" onClick={list.refresh}>Refresh</button>
    </form>
    {list.loading && <p role="status">Loading Monnify collections…</p>}
    {(list.error||error) && <p role="alert">{list.error||error}</p>}
    {message && <p role="status">{message}</p>}
    {list.data?.collections.length ? <div className="table-scroll"><table>
      <thead><tr><th>Service</th><th>Reference</th><th>Total</th><th>Status</th><th>Provider check</th></tr></thead>
      <tbody>{list.data.collections.map(row=><tr key={row.kind+row.id}>
        <th scope="row">{row.service}</th><td>{row.reference}<small style={{display:"block"}}>{row.providerReference}</small></td>
        <td>{money(Number(row.amountMinor),row.currency)}</td><td>{row.status.replaceAll("_"," ").toLowerCase()}</td>
        <td><button type="button" disabled={!!busy||!list.data?.configured||!row.providerReference||terminal.has(row.status)} onClick={()=>void reconcile(row)}>{busy===row.id?"Checking…":"Verify"}</button></td>
      </tr>)}</tbody>
    </table></div>:list.data && <p>No matching collections.</p>}
  </section>;
}
