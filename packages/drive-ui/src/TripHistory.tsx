'use client';
import {DriveSkeleton} from './DriveSkeleton';
import {useEffect,useRef,useState} from 'react';
import {api,DriveError,errorText,signIn} from './client';
import {className,money,shortPlace,type Detail,type Point} from './model';
import {Button,Car,Icon,Modal,Notice} from './ui';
import {TripRating} from './Profile';
import {activityPath,activityGroups,appendActivity,filterCount,statusLabel,EMPTY_FILTERS,type ActivityFilters,type ActivityRide,type ActivityPage} from './activity-model';
import DriveMap from './Map';
// Only the newest completed card mounts a route map, and only while visible.
function useVisible(){const host=useRef<HTMLElement|null>(null),[visible,setVisible]=useState(false);useEffect(()=>{if(!host.current)return;if(typeof IntersectionObserver==='undefined'){setVisible(true);return;}const observer=new IntersectionObserver(entries=>setVisible(entries.some(entry=>entry.isIntersecting)),{rootMargin:'80px',threshold:0.01});observer.observe(host.current);return()=>observer.disconnect();},[]);return {host,visible};}
export function TripRouteMap({detail}:{detail:Detail}){const {host,visible}=useVisible(),route=detail.pricing.route;return <figure ref={host} className="d-trip-route-map" aria-label={'Trip route from '+detail.pickup.label+' to '+detail.dropoff.label}>{visible?<DriveMap showFitControl={false} pickup={detail.pickup} dropoff={detail.dropoff} route={route} rideClass={detail.pricing.rideClass}/>:<div className="d-trip-map-placeholder">Trip route map</div>}<figcaption>{(detail.pricing.distanceMeters/1000).toFixed(1)} km · {Math.ceil(detail.pricing.durationSeconds/60)} min est.{!route?.geometry.coordinates.length?' · Route line unavailable':''}</figcaption></figure>;}
export default function TripHistory({signed,busy,onOpen,onRebook}:{signed:boolean;busy:boolean;onOpen:(id:string)=>void;onRebook:(pickup:Point,dropoff:Point,purpose:'PERSONAL'|'WORK')=>void}){
 const[filters,setFilters]=useState<ActivityFilters>(EMPTY_FILTERS),[showFilters,setShowFilters]=useState(false),[rating,setRating]=useState<ActivityRide|null>(null),[label,setLabel]=useState<ActivityRide|null>(null),[labelBusy,setLabelBusy]=useState(false),[labelError,setLabelError]=useState('');
 const path=activityPath(filters);
 const [result,setResult]=useState<{path:string;page:ActivityPage}|null>(null);
 const [failure,setFailure]=useState<{path:string;message:string;older:boolean}|null>(null);
 const [loading,setLoading]=useState(false),[retry,setRetry]=useState(0);
 const request=useRef<AbortController|null>(null);
 const data=signed&&result?.path===path?result.page:null;
 const error=signed&&failure?.path===path?failure:null;

 async function load(cursor?:string) {
  if(request.current)return;
  const controller=new AbortController();
  request.current=controller;
  setLoading(true);
  setFailure(null);
  try {
   const page=await api<ActivityPage>(activityPath(filters,cursor),'GET',undefined,undefined,controller.signal);
   if(controller.signal.aborted)return;
   setResult(prior=>({path,page:cursor&&prior?.path===path
    ? {rides:appendActivity(prior.page.rides,page.rides),nextCursor:page.nextCursor}:page}));
  } catch(cause) {
   if(controller.signal.aborted)return;
   const accessLost=cause instanceof DriveError&&(cause.status===401||cause.status===403);
   if(accessLost)setResult(null);
   setFailure({path,message:errorText(cause),older:!accessLost&&Boolean(cursor)});
  } finally {
   if(request.current===controller){request.current=null;setLoading(false);}
  }
 }

 useEffect(()=>{
  setResult(prior=>signed&&prior?.path===path?prior:null);
  if(!signed){setLoading(false);setFailure(null);return;}
  void load();
  const reconnect=()=>{if(!request.current)setRetry(n=>n+1);};
  window.addEventListener('online',reconnect);
  return()=>{
   request.current?.abort();
   request.current=null;
   window.removeEventListener('online',reconnect);
  };
 },[signed,path,retry]);

 function more(){if(data?.nextCursor)void load(data.nextCursor);}
 const count=filterCount(filters),groups=activityGroups(data?.rides??[]);
 return <section className="da-activity" aria-label="Activity"><header className="da-activity-heading"><h1>Activity</h1><button type="button" className="da-filter-button" aria-label={'Filters'+(count?' · '+count+' applied':'')} onClick={()=>setShowFilters(true)}><svg className="d-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M3 6h7m4 0h7M3 12h12m4 0h2M3 18h3m4 0h11"/><circle cx="12" cy="6" r="2"/><circle cx="17" cy="12" r="2"/><circle cx="8" cy="18" r="2"/></svg>{count>0&&<span>{count}</span>}</button></header>
 {signed?<> {count>0&&<div className="da-activity-filter-summary"><span>{filters.purpose==='ALL'?'All profiles':filters.purpose==='WORK'?'Work':'Personal'} · {filters.status==='ALL'?'All trips':statusLabel(filters.status)}{filters.start||filters.end?' · Custom dates':''}</span><button className="d-text-button" onClick={()=>setFilters({...EMPTY_FILTERS})}>Clear</button></div>}{error&&<Notice error>{error.message} <button type="button" className="d-text-button" onClick={()=>error.older?more():setRetry(n=>n+1)}>Try again</button></Notice>}{data&&loading&&<span className="d-muted" role="status">Updating trips…</span>}{!data&&!error&&<DriveSkeleton label="Loading your trips" shape="vehicle"/>}{data&&!data.rides.length&&<div className="d-empty"><Icon name="trip"/><h2>{count?'No matching trips':'Your journeys start here'}</h2><p>{count?'Try another profile, status or date range.':'Completed, cancelled and upcoming rides will appear here.'}</p>{count>0&&<Button secondary onClick={()=>setFilters({...EMPTY_FILTERS})}>Clear filters</Button>}</div>}
 {groups.map((group,groupIndex)=><section className="da-activity-month" key={group.key} aria-label={group.title}><h2>{group.title}</h2>{group.rides.map((row,index)=><ActivityCard key={row.ride.id} row={row} featured={groupIndex===0&&index===0&&row.ride.status==='COMPLETED'} busy={busy||labelBusy} onOpen={()=>onOpen(row.ride.id)} onRate={()=>setRating(row)} onRebook={()=>onRebook(row.pickup,row.dropoff,row.ride.tripPurpose==='WORK'?'WORK':'PERSONAL')} onLabel={()=>{setLabel(row);setLabelError('');}}/>)}</section>)}{data?.nextCursor&&<Button secondary disabled={loading} onClick={more}>{loading?'Loading…':'Load older trips'}</Button>}</>:<div className="d-empty"><Icon name="trip"/><h2>Your trips, in one place</h2><Button onClick={()=>void signIn()}>Sign in to see your trips</Button></div>}
 {showFilters&&<Filters applied={filters} onClose={()=>setShowFilters(false)} onApply={next=>{setFilters(next);setShowFilters(false);}}/>}
 {rating&&<Modal title="Trip rating" onClose={()=>setRating(null)}><TripRating rideId={rating.ride.id} onSaved={()=>{setRating(null);setRetry(n=>n+1);}}/></Modal>}
 {label&&<Modal title="Trip profile" onClose={()=>{if(!labelBusy)setLabel(null);}}><p>Choose how this trip appears in your history and work records. This label does not change the fare or payer.</p>{labelError&&<Notice error>{labelError}</Notice>}<div className="da-profile-choices">{(['PERSONAL','WORK'] as const).map(purpose=><Button key={purpose} secondary={purpose!==label.ride.tripPurpose} disabled={labelBusy} onClick={()=>{setLabelBusy(true);void api('/v1/drive/activity/'+label.ride.id+'/purpose','PATCH',{purpose}).then(()=>{setLabel(null);setRetry(n=>n+1);}).catch(e=>setLabelError(errorText(e))).finally(()=>setLabelBusy(false));}}>{purpose==='PERSONAL'?'Personal':'Work'}</Button>)}</div></Modal>}
 </section>;
}
function ActivityCard({row,featured,busy,onOpen,onRate,onRebook,onLabel}:{row:ActivityRide;featured:boolean;busy:boolean;onOpen:()=>void;onRate:()=>void;onRebook:()=>void;onLabel:()=>void}){const final=['COMPLETED','CANCELLED'].includes(row.ride.status),charge=row.amounts.chargedMinor,date=new Date(row.ride.createdAt).toLocaleString(undefined,{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});return <article className={'da-activity-card'+(featured?' featured':'')}>
 {featured&&<TripRouteMap detail={row}/>}
 <button type="button" className="da-activity-trip" disabled={busy} onClick={onOpen} aria-label={'View trip to '+row.dropoff.label}><span className="da-activity-car"><Car kind={row.pricing.rideClass}/></span><span className="da-activity-trip-copy"><strong>{shortPlace(row.dropoff.label)}</strong><small>{date} · {statusLabel(row.ride.status)}</small>{!featured&&<small>{className(row.pricing.rideClass)}</small>}</span><span className="da-activity-fare"><strong>{charge!==null?money(charge,row.pricing.currency):!final?money(row.pricing.totalMinor,row.pricing.currency):'—'}</strong><small>{charge!==null?'Charged':!final?'Booked fare':'Receipt pending'}</small></span></button>
 {row.amounts.returnedMinor!=null&&row.amounts.returnedMinor>0&&<p className="da-activity-return">{money(row.amounts.returnedMinor,row.pricing.currency)} returned / released</p>}
 {final&&<div className="da-activity-actions">{row.ride.status==='COMPLETED'&&(row.canRate||row.rating!==null)&&<button type="button" disabled={busy} onClick={onRate}>{row.rating!==null?'★ '+row.rating+' · Your rating':'Add rating'}</button>}<button type="button" disabled={busy} onClick={onRebook}>Rebook</button><button type="button" disabled={busy} className="da-trip-profile" onClick={onLabel}><Icon name={row.ride.tripPurpose==='WORK'?'work':'user'}/>{row.ride.tripPurpose==='WORK'?'Work':'Personal'}</button></div>}
 </article>;}
function Filters({applied,onClose,onApply}:{applied:ActivityFilters;onClose:()=>void;onApply:(value:ActivityFilters)=>void}){const[draft,setDraft]=useState({...applied}),[error,setError]=useState('');return <Modal title="Filters" onClose={onClose}><form className="da-activity-filters" onSubmit={e=>{e.preventDefault();if(draft.start&&draft.end&&draft.start>draft.end){setError('End date must be on or after the start date.');return;}onApply(draft);}}><fieldset><legend>Services</legend><div className="da-filter-chips"><span className="da-service-chip"><Icon name="car"/>Drive rides</span></div></fieldset><fieldset><legend>Profile</legend><div className="da-filter-chips">{(['ALL','PERSONAL','WORK'] as const).map(value=><button type="button" key={value} aria-pressed={draft.purpose===value} onClick={()=>setDraft({...draft,purpose:value})}>{value==='ALL'?'All profiles':value==='PERSONAL'?'Personal':'Work'}</button>)}</div></fieldset><fieldset><legend>Trip status</legend><div className="da-filter-chips">{(['ALL','COMPLETED','CANCELLED','ACTIVE'] as const).map(value=><button key={value} type="button" aria-pressed={draft.status===value} onClick={()=>setDraft({...draft,status:value})}>{value==='ALL'?'All trips':value==='ACTIVE'?'Active & upcoming':statusLabel(value)}</button>)}</div></fieldset><fieldset><legend>Custom dates</legend><div className="da-filter-dates"><label>Start date<input type="date" value={draft.start} max={draft.end||undefined} onChange={e=>{setError('');setDraft({...draft,start:e.target.value});}}/></label><label>End date<input type="date" value={draft.end} min={draft.start||undefined} onChange={e=>{setError('');setDraft({...draft,end:e.target.value});}}/></label></div></fieldset>{error&&<Notice error>{error}</Notice>}<div className="da-filter-footer"><Button secondary onClick={()=>{setError('');setDraft({...EMPTY_FILTERS});}}>Clear all</Button><Button type="submit">Apply</Button></div></form></Modal>;}
