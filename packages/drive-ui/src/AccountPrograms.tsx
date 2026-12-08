'use client';
import {DriveSkeleton} from './DriveSkeleton';
import {useEffect,useState} from 'react';
import {api,DriveError,isNative} from './client';
import {money,type Role} from './model';
import {AccountHeader,AccountRow} from './account-ui';
import {Button,Icon,Notice,Toggle} from './ui';
import {openDriver} from './account-data';
import {walletHref,openNativeWallet} from './wallet-links';
import {PROGRAM_REFRESH,refreshPrograms,useProgramAction} from './program-client';
export function FundingLink(){const[error,setError]=useState('');async function open(){setError('');try{await openNativeWallet('fund');}catch(cause){setError(cause instanceof Error?cause.message:'Could not open Bazaara Wallet. Please try again.');}}return <>{error&&<Notice error>{error}</Notice>}<a className="d-button secondary" href={walletHref('fund')} target="_blank" rel="noopener noreferrer" onClick={e=>{if(isNative()){e.preventDefault();void open();}}}>Add money with card or bank</a></>;}
export function useProgramLoad<T>(path:string,enabled=true,read?:(()=>Promise<T>)){
 const [snapshot,setSnapshot]=useState<{path:string;read?:()=>Promise<T>;value:T}|null>(null);
 const [failure,setFailure]=useState<{path:string;read?:()=>Promise<T>;message:string}|null>(null);
 const [pending,setPending]=useState(enabled),[attempt,setAttempt]=useState(0);
 const data=enabled&&snapshot?.path===path&&snapshot.read===read?snapshot.value:null;
 const error=enabled&&failure?.path===path&&failure.read===read?failure.message:'';
 useEffect(()=>{
  if(!enabled)return;
  const update=()=>setAttempt(n=>n+1);
  window.addEventListener(PROGRAM_REFRESH,update);
  window.addEventListener('online',update);
  return()=>{window.removeEventListener(PROGRAM_REFRESH,update);window.removeEventListener('online',update);};
 },[enabled]);
 useEffect(()=>{
  if(!enabled){setSnapshot(null);setFailure(null);setPending(false);return;}
  const controller=new AbortController();
  const current=()=>!controller.signal.aborted;
  setPending(true);
  setFailure(null);
  void Promise.resolve().then(()=>current()?(read?read():api<T>(path,'GET',undefined,undefined,controller.signal)):undefined)
   .then(value=>{if(current()&&value!==undefined)setSnapshot({path,read,value});})
   .catch(cause=>{
    if(!current())return;
    if(cause instanceof DriveError&&(cause.status===401||cause.status===403))setSnapshot(null);
    setFailure({path,read,message:cause instanceof Error?cause.message:'Could not load this page.'});
   }).finally(()=>{if(current())setPending(false);});
  return()=>controller.abort();
 },[path,enabled,attempt,read]);
 return{data,loading:enabled&&(pending||(!data&&!error)),error,reload:()=>setAttempt(n=>n+1)};
}
type PlanQuote={plan:string;period:string;startsAt:string;endsAt:string;priceMinor:number;commissionBps:number;currency:string};
type DriverPlans={
 canPurchase:boolean;
 directSandboxPayments?:boolean;
 commissionBps?:number;
 autoRenew?:boolean;
 priceMinor?:number;
 plan:string;
 endsAt:string|null;
 catalogue:{currency:string;standardCommissionBps:number;proposals:{name:string;commissionBps:number;pricesMinor:Record<string,number>}[]};
};

export function PlusPage({role,onExit}:{role:Role;onExit:()=>void}){
 const {data,loading,error,reload}=useProgramLoad<DriverPlans>('/v1/drive/driver/plus',role==='DRIVER');
 const catalogue=data?.catalogue;
 const action=useProgramAction();
 const [quote,setQuote]=useState<PlanQuote|null>(null);
 const [autoRenew,setAutoRenew]=useState(false);
 const [period,setPeriod]=useState('Monthly');
 const [method,setMethod]=useState<'WALLET'|'MONNIFY_BANK'|'MONNIFY_CARD'>('WALLET');
 type DirectPayment={id:string;status:string;checkoutUrl:string|null;amountMinor:number;currency:string;providerReference:string|null};
 const direct=useProgramLoad<{payment:DirectPayment|null}>('/v1/drive/driver/plus/direct-payment',role==='DRIVER'&&data?.directSandboxPayments===true);
 const previous=direct.data?.payment;
 async function verifyDirect(){if(!previous)return;const result=await action.write<{payment:DirectPayment}>('/v1/drive/driver/plus/direct-payment/'+previous.id+'/reconcile',{});action.setNotice(result.payment.status==='ACTIVATED'?'Driver plan activated.':'Payment status: '+result.payment.status);direct.reload();reload();}
 async function review(plan:string,period:string){
    setAutoRenew(false);
    setMethod('WALLET');
    setQuote(await action.write<PlanQuote>('/v1/drive/driver/plus/quote',{plan,period}));
 }
 async function purchase(selected:PlanQuote){
   const {plan,period,startsAt,priceMinor,commissionBps}=selected;
    if(method!=='WALLET'){
      try{await action.write('/v1/drive/driver/plus/direct-payment',{plan,period,startsAt,priceMinor,commissionBps,accept:true,paymentMethod:method});setQuote(null);action.setNotice('Open the sandbox checkout below, then verify your payment.');}finally{direct.reload();}return;
    }
    await action.write('/v1/drive/driver/plus',{plan,period,startsAt,priceMinor,commissionBps,accept:true,autoRenew});
   setQuote(null);
   action.setNotice('Driver plan activated.');
   reload();
 }
 function closeReview(){
   if(action.busy)return;
   setQuote(null);
   action.setError('');
 }
 const expiry=quote&&new Date(quote.endsAt).toLocaleString('en-NG',{timeZone:'Africa/Lagos',dateStyle:'medium',timeStyle:'short'});
 return <section className="da-page dd-plans-page">
   <AccountHeader title={quote?'Review subscription':'Driver plans'} onBack={quote?closeReview:onExit}/>
   <div className="da-body dd-plans-body">
     {loading&&!data&&<DriveSkeleton label="Loading plans" rows={3}/> }
     {error&&<><Notice error>{error}</Notice><Button secondary onClick={reload}>Retry</Button></>}
     {action.error&&<><Notice error>{action.error}</Notice><FundingLink/></>}
      {action.notice&&<Notice>{action.notice}</Notice>}
      {data?.directSandboxPayments&&direct.error&&<Notice error>{direct.error}</Notice>}
      {data?.directSandboxPayments&&previous&&<section className="dd-plan-card dd-checkout-card"><h2>Latest sandbox subscription payment</h2><p>{money(previous.amountMinor,previous.currency)} · {previous.status}</p>{previous.providerReference&&<small>Reference: {previous.providerReference}</small>}{previous.status==='PENDING'&&previous.checkoutUrl&&<p><a className="d-button secondary" href={previous.checkoutUrl} target="_blank" rel="noopener noreferrer">Open Monnify sandbox checkout</a></p>}{previous.providerReference&&previous.status!=='ACTIVATED'&&<Button secondary disabled={action.busy} onClick={()=>void action.run(verifyDirect)}>Verify payment</Button>}{['INIT_REVIEW','INITIALIZING','REVIEW_REQUIRED'].includes(previous.status)&&<p>Contact support before starting another payment.</p>}</section>}
      {quote ? <>
       <section className="dd-plan-hero">
         <div><p>{quote.period} subscription</p><h2>{quote.plan}</h2></div>
         <strong>{quote.commissionBps/100}% commission</strong>
       </section>
       <section className="dd-plan-card dd-checkout-card" aria-label="Confirm Driver plan">
         <h2>Payment summary</h2>
         <dl>
           <div><dt>Payment method</dt><dd>{data?.directSandboxPayments?<select aria-label="Payment method" value={method} disabled={action.busy} onChange={e=>{setMethod(e.target.value as typeof method);setAutoRenew(false);}}><option value="WALLET">Bazaara Wallet</option><option value="MONNIFY_BANK">Bank transfer (sandbox)</option><option value="MONNIFY_CARD">Card (sandbox)</option></select>:'Bazaara Wallet'}</dd></div>
           <div><dt>{autoRenew?'Next renewal':'Expires'}</dt><dd>{expiry} WAT</dd></div>
           <div className="dd-plan-total"><dt>Due today</dt><dd>{money(quote.priceMinor,quote.currency)}</dd></div>
         </dl>
       </section>
        {method==='WALLET'&&<div className="dd-plan-card dd-renew-choice">
         <Toggle title="Auto-renew from Wallet" subtitle={money(quote.priceMinor,quote.currency)+' per renewal. Turn off anytime. If funds are low, Standard applies at expiry.'} checked={autoRenew} disabled={action.busy} onChange={()=>setAutoRenew(value=>!value)}/>
        </div>}
        <div className="dd-plan-pay"><Button busy={action.busy} onClick={()=>void action.run(()=>purchase(quote))}>{method==='WALLET'?'Pay '+money(quote.priceMinor,quote.currency)+' from Wallet':'Continue to Monnify sandbox'}</Button></div>
     </> : catalogue&&<>
       <section className="dd-plan-hero">
         <div><p>Current plan</p><h2>{data?.plan==='FULL_TIME'?'Full-time':data?.plan==='BASIC'?'Standard':data?.plan}</h2></div>
         <strong>{(data?.commissionBps??catalogue.standardCommissionBps)/100}% commission</strong>
       </section>
       {data?.plan!=='BASIC'&&data?.endsAt&&<section className="dd-plan-card dd-checkout-card">
         <h2>{data.autoRenew?'Auto-renewal on':'Current subscription'}</h2>
         <p>{data.autoRenew?'Renews':'Expires'} {new Date(data.endsAt).toLocaleString('en-NG',{timeZone:'Africa/Lagos'})} WAT.</p>
         {data.autoRenew&&<Button secondary disabled={action.busy} onClick={()=>void action.run(async()=>{
           await action.write('/v1/drive/driver/plus/renewal',{},'DELETE');
           action.setNotice('Auto-renewal turned off.');
           reload();
         })}>Turn off auto-renewal</Button>}
       </section>}
       <h2 className="dd-plan-heading">Compare plans</h2>
       <div className="dd-plan-periods" role="group" aria-label="Subscription duration">
         {Object.keys(catalogue.proposals[0]?.pricesMinor??{}).map(duration=><button type="button" key={duration} aria-pressed={period===duration} disabled={action.busy} onClick={()=>setPeriod(duration)}>{duration}</button>)}
       </div>
       <div className="dd-plans-grid">
         <article className="dd-plan-card dd-plan-option"><div><h3>Standard</h3><p>{catalogue.standardCommissionBps/100}% commission</p></div><strong>Free</strong></article>
         {catalogue.proposals.map(plan=>{
           const amount=plan.pricesMinor[period];
           if(amount===undefined)return null;
           const price=money(amount,catalogue.currency);
           const content=<><span><strong>{plan.name}</strong><small>{plan.commissionBps/100}% commission</small></span><span><strong>{price}</strong><small>{period}</small></span></>;
           return data?.canPurchase
             ? <button type="button" className="dd-plan-card dd-plan-option" key={plan.name} disabled={action.busy} onClick={()=>void action.run(()=>review(plan.name,period))}>{content}<Icon name="chevron"/></button>
             : <article className="dd-plan-card dd-plan-option" key={plan.name}>{content}</article>;
         })}
       </div>
     </>}
   </div>
 </section>;
}

export type Offer={id:string;status:string;code:string;title:string;cashbackMinor:number;minimumFareMinor:number;endsAt:string;available:boolean};
export function PromotionsPage({onExit}:{onExit:()=>void}){
 const load=useProgramLoad<{promotions:Offer[]}>('/v1/drive/promotions'),action=useProgramAction(),[code,setCode]=useState(''),[page,setPage]=useState<'list'|'code'|'detail'>('list'),[selected,setSelected]=useState<Offer|null>(null);
 const back=()=>page==='list'?onExit():setPage('list');
 return <section className="da-page"><AccountHeader title={page==='code'?'Enter promo code':page==='detail'?'Promotion details':'Promotions'} onBack={back}/><div className="da-body">
 {action.error&&<Notice error>{action.error}</Notice>}{action.notice&&<Notice>{action.notice}</Notice>}
 {page==='code'?<form className="d-form" onSubmit={e=>{e.preventDefault();void action.run(async()=>{const result=await action.write<{status:string}>('/v1/drive/promotions/redeem',{code:code.trim()});if(action.alive.current){setCode('');setPage('list');action.setNotice(result.status==='SAVED'?'Promotion added. Review its terms and select it at booking.':'This promotion is already '+result.status.toLowerCase()+'.');refreshPrograms();}});}}><label>Promo code<input autoFocus required minLength={3} maxLength={40} value={code} onChange={e=>setCode(e.target.value)} autoCapitalize="characters" autoComplete="off" placeholder="Enter promo code"/></label><p className="da-help-text">Your saved code can be selected for an eligible ride.</p><Button type="submit" disabled={action.busy||code.trim().length<3}>{action.busy?'Checking code…':'Apply code'}</Button></form>:page==='detail'&&selected?<><div className="dx-empty"><Icon name="gift"/><h2>{selected.title}</h2></div><div className="da-card" style={{padding:20}}><dl className="dx-offer-terms"><dt>Benefit</dt><dd>{money(selected.cashbackMinor,'NGN')} cashback after completion</dd><dt>Applies to</dt><dd>Eligible Drive rides</dd><dt>Minimum booked fare</dt><dd>{money(selected.minimumFareMinor,'NGN')}</dd><dt>Expires</dt><dd>{new Date(selected.endsAt).toLocaleString(undefined,{dateStyle:'long',timeStyle:'short'})}</dd><dt>Code</dt><dd>{selected.code}</dd><dt>Status</dt><dd>{selected.available?'Available':selected.status.toLowerCase()}</dd></dl></div><Button disabled={!selected.available} onClick={()=>{action.setNotice('Select '+selected.code+' in the Promotion field when confirming an eligible ride.');setPage('list');}}>Use at booking</Button></>:<><div className="da-card"><button type="button" className="da-row" onClick={()=>setPage('code')}><Icon name="gift"/><span className="da-row-copy"><strong>Enter promo code</strong></span><Icon name="chevron"/></button></div><h2>Your promotions</h2>{load.loading?<DriveSkeleton label="Loading promotions"/>:load.error?<><Notice error>{load.error}</Notice><Button secondary onClick={load.reload}>Retry promotions</Button></>:load.data?.promotions.length?<div className="da-offers">{load.data.promotions.map(item=><article className="da-card da-offer" key={item.id}><h3>{item.title}</h3><strong>{money(item.cashbackMinor,'NGN')} cashback</strong><p>Minimum fare {money(item.minimumFareMinor,'NGN')}</p><div className="dx-inline" style={{justifyContent:'space-between',borderTop:'1px solid var(--line)',paddingTop:12}}><Button secondary onClick={()=>{setSelected(item);setPage('detail');}}>View offer</Button><small>{item.available?Math.max(0,Math.ceil((Date.parse(item.endsAt)-Date.now())/86400000))+' days left':item.status.toLowerCase()}</small></div></article>)}</div>:<div className="da-empty"><Icon name="gift"/><h3>No promotions yet</h3><p>Add a valid code when an offer is available.</p></div>}</>}
 <p className="da-help-text">One eligible promotion per booking. These funded offers are cashback: the full fare is paid from Wallet, then cashback is credited after a completed trip. Family-funded cashback goes to the paying organiser’s Wallet. Cancelled trips do not earn cashback.</p>
 </div></section>;
}
