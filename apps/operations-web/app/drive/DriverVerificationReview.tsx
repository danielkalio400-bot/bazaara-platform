'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {ApiError,createApiClient as createPlatformClient} from '@bazaara/api-client';
import {EVIDENCE_LABELS,REVIEW_CHECKS,DRIVER_CATEGORIES,DRIVE_COUNTRIES,EXPIRING_DOCUMENTS,VEHICLE_PHOTO_KINDS,evidenceIssues,requiredEvidence,needsDocumentSelfieCheck,minimumVehicleModelYear,selectionIssue,type DriverVerificationCase,type VehicleCatalogEntry,type FactoryPaint} from '@bazaara/contracts';
import {createApiClient} from '../../lib/operations-api';
import './driver-verification-review.css';
/* BAZAARA_PLATFORM_SYNC_LOADERS_V1 */
import {useSyncGuard, useSyncReload} from "../../../../packages/platform-sync/src/react";


const platformOptions = {baseUrl:process.env.NEXT_PUBLIC_API_BASE_URL||'http://localhost:4000',credentials:'include'} as const;
const api = createApiClient(platformOptions);
const syncOptions = createPlatformClient(platformOptions).syncOptions();
const message = (error: unknown) => error instanceof Error ? error.message : 'Unable to complete this request.';
type ReviewCase=DriverVerificationCase&{userId:string;accountStanding?:string;displayName:string;makeName:string;modelName:string;catalogEntry:VehicleCatalogEntry|null;providerSessionId:string|null;providerPortalUrl:string|null};
type EvidenceReview = {
  evidenceId: string; decision: 'VERIFIED' | 'UPDATE_REQUIRED' | 'REJECTED';
  expiresAt: string | null; note: string; reviewedAt: string;
};
type ReviewActivity = { action: string; createdAt: string; actorUserId: string | null; metadata: { kind?: string; decision?: string; note?: string } | null };
const reviewLabel = { VERIFIED: 'Verified', UPDATE_REQUIRED: 'Update required', REJECTED: 'Rejected' };
type Decision = 'APPROVED' | 'NEEDS_CHANGES' | 'REJECTED';
const awaitingReview = (application: ReviewCase) => ['SUBMITTED', 'CATALOG_REVIEW'].includes(application.status);
const hasException = (application: ReviewCase) => ['CATALOG_REVIEW', 'NEEDS_CHANGES'].includes(application.status) ||
  (awaitingReview(application) && (application.providerStatus === 'FAILED' || !application.providerConfigured));
const statusLabel = (status: string) => ({
  SUBMITTED: 'Ready for review',
  CATALOG_REVIEW: 'Needs factory details',
  NEEDS_CHANGES: 'Changes requested',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
}[status] ?? status.replaceAll('_', ' '));

export default function DriverVerificationReview({ driverId }: { driverId?: string }) {
const __bzSyncGuard0=useSyncGuard();
useSyncReload(()=>load(),["drive.verification","drive.catalog","drive.rides","drive.account","wallet","notifications","access"],{...syncOptions,onAccessLost:()=>{__bzSyncGuard0();setCases([]);setLoaded(true);setNotice('');setError('Your access changed. Sign in again or contact an authorized administrator.');setCatalog(false);}});
const [cases,setCases]=useState<ReviewCase[]>([]),[loaded,setLoaded]=useState(false),[error,setError]=useState(''),[filter,setFilter]=useState(driverId ? 'ALL' : 'EXCEPTIONS'),[catalog,setCatalog]=useState(false),alive=useRef(true),loading=useRef(false);
 const [providers, setProviders] = useState<{ ninStatus: string; faceStatus: string } | null>(null);
 const [query, setQuery] = useState('');
 const [selectedId, setSelectedId] = useState('');
 const [notice, setNotice] = useState('');
 const load = useCallback(async () => {
   if (loading.current) return;
   const isCurrent = __bzSyncGuard0();
   loading.current = true;
   try {
     const result = await api.get<{ cases: ReviewCase[]; providers?: { ninStatus: string; faceStatus: string } }>('/v1/admin/drive/verification', {
       query: { userId: driverId },
       cache: 'no-store',
       maxRetries: 0,
     });
     if (alive.current && isCurrent()) {
       setProviders(result.providers ?? null);
       setCases(current => {
         const previous = new Map(current.map(c => [c.id, c]));
         return result.cases.map(c => {
           const newer = previous.get(c.id);
           return newer && newer.version > c.version ? newer : c;
         });
       });
       setLoaded(true);
       setError('');
     }
   } catch (error) {
     if (alive.current && isCurrent()) {
       if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
         setCases([]);
         setCatalog(false);
         setNotice('');
       }
       setLoaded(true);
       setError(message(error));
     }
   } finally {
     loading.current = false;
   }
 }, [driverId, __bzSyncGuard0]);
 useEffect(()=>{alive.current=true;void load();const refresh=()=>{if(document.visibilityState==='visible')void load();};window.addEventListener('focus',refresh);return()=>{alive.current=false;window.removeEventListener('focus',refresh);};},[load]);
 const waitingForFaceCheck = cases.some(application => application.providerStatus === 'PENDING');
 useEffect(() => {
   if (!waitingForFaceCheck) return;
   const timer = window.setInterval(() => {
     if (document.visibilityState === 'visible') void load();
   }, 30_000);
   return () => window.clearInterval(timer);
 }, [load, waitingForFaceCheck]);
 const shown = cases.filter(c => {
   const matchesStatus = c.status !== 'DRAFT' && (filter === 'ALL' || (filter === 'PENDING' && awaitingReview(c)) ||
     (filter === 'EXCEPTIONS' && hasException(c)) || c.status === filter);
   const searchText = [c.displayName, c.userId, c.makeName, c.modelName, c.vehicle?.plateNumber].join(' ').toLowerCase();
   return matchesStatus && query.toLowerCase().trim().split(/\s+/).every(term => searchText.includes(term));
 });
 const selected = shown.find(c => c.id === selectedId) ?? shown[0];

 function decisionSaved(updated: DriverVerificationCase) {
   setCases(current => current.map(c => c.id === updated.id ? { ...c, ...updated } : c));
   setNotice(updated.status === 'APPROVED' ? 'Driver and vehicle approved.'
     : updated.status === 'NEEDS_CHANGES' ? 'Changes requested. The driver can correct and resubmit the application.'
     : 'Application rejected.');
 }

 return (
   <section className="ov-review" aria-labelledby="ov-queue-title">
     <div className="ov-heading">
       <div>
         <h2 id="ov-queue-title">{driverId ? 'Driver application' : 'Driver applications'}</h2>
         {!driverId && loaded && !error && <p role="status">{cases.filter(hasException).length} exceptions · {cases.filter(awaitingReview).length} awaiting eligibility review</p>}
         {providers && !error && <p>NINAuth · {statusLabel(providers.ninStatus)} · Veriff · {statusLabel(providers.faceStatus)}</p>}
       </div>
       <button type="button" onClick={() => void load()}>Refresh applications</button>
     </div>
     {error && <p className="ov-error" role="alert">{error}</p>}
     {notice && <p className="ov-notice" role="status">{notice}</p>}
     {!loaded && <p role="status">Loading private applications…</p>}
     {loaded && !error && (
       <div className={driverId ? undefined : 'ov-queue-layout'}>
         {!driverId && <aside className="ov-queue" aria-label="Filter and select applications">
           <label>Search<input type="search" value={query} placeholder="Driver, vehicle or plate" onChange={e => setQuery(e.target.value)} /></label>
           <label>Status<select value={filter} onChange={e => setFilter(e.target.value)}>
             <option value="EXCEPTIONS">Exceptions</option><option value="PENDING">Awaiting eligibility review</option><option value="ALL">All recent applications</option>
             <option value="NEEDS_CHANGES">Changes requested</option><option value="APPROVED">Approved</option><option value="REJECTED">Rejected</option>
           </select></label>
           <ul>
             {shown.map(c => <li key={c.id}><button type="button" aria-pressed={c.id === selected?.id} onClick={() => setSelectedId(c.id)}>
               <strong>{c.displayName}</strong>
               <span>{c.makeName} {c.modelName}{c.vehicle ? ` · ${c.vehicle.plateNumber}` : ''}</span>
               <small>Application · {statusLabel(c.status)}</small>
               <small>Veriff · {statusLabel(c.providerStatus)}</small>
             </button></li>)}
           </ul>
           {cases.length === 200 && <small>Showing up to 200 recent applications.</small>}
         </aside>}
         {selected
           ? <CaseReview key={`${selected.id}:${selected.version}`} application={selected} reload={load} onDecision={decisionSaved} />
           : <p className="ov-empty">{driverId
             ? 'This driver has no submitted application. Ask them to finish onboarding and submit their documents in Bazaara Driver.'
             : 'No applications match this view.'}</p>}
       </div>
     )}
     {loaded && !error && <details open={catalog} onToggle={e => setCatalog(e.currentTarget.open)}>
       <summary>Manufacturer-backed vehicle catalog</summary>
       <p>Add a make, model or exact year, market, trim and paint after checking official manufacturer documentation.</p>
       {catalog && <CatalogEditor onSaved={load} />}
     </details>}
   </section>
 );
}
function CaseReview({ application: c, reload, onDecision }: {
  application: ReviewCase;
  reload: () => Promise<void>;
  onDecision: (application: DriverVerificationCase) => void;
}) {
  const [files, setFiles] = useState<Record<string, { url: string; contentType: string }>>({});
  const [reviews, setReviews] = useState<Record<string, EvidenceReview>>({});
  const [history, setHistory] = useState<ReviewActivity[]>([]);
  const [activeFile, setActiveFile] = useState('');
  const [checkNote, setCheckNote] = useState('');
  const [checkDate, setCheckDate] = useState('');
  const [contact, setContact] = useState<{email:string|null;phone:string|null} | null>(null);
  const [contactError, setContactError] = useState('');
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [seats, setSeats] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState('');
  const [fileError, setFileError] = useState('');
  const [decisionError, setDecisionError] = useState('');
  const [catalog, setCatalog] = useState(false);
  const urls = useRef<string[]>([]);
  const alive = useRef(true);
  const writeKey = useRef<{ body: string; key: string } | null>(null);
  const evidenceRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      evidenceRequest.current?.abort();
      urls.current.forEach(URL.revokeObjectURL);
      urls.current = [];
    };
  }, []);

  useEffect(() => {
    const request = new AbortController();
    void api.get<{reviews: EvidenceReview[];history: ReviewActivity[]}>(`/v1/admin/drive/verification/${c.id}/evidence-reviews`, {
      cache: 'no-store', maxRetries: 0, signal: request.signal,
    }).then(result => {
      if (!request.signal.aborted) {
        setReviews(Object.fromEntries(result.reviews.map(review => [review.evidenceId, review])));
        setHistory(result.history);
      }
    }).catch(cause => { if (!request.signal.aborted) setFileError(message(cause)); });
    return () => request.abort();
  }, [c.id, c.version]);

  const v = c.vehicle;
  const entry = c.catalogEntry;
  const paint = entry?.paints.find(p => p.id === v?.paintId);
  const solution = c.providerSolution ?? c.requiredProviderSolution;
  const minimumYear = v ? minimumVehicleModelYear(v.rideClass) : null;
  const required = requiredEvidence(c.identityType);
  const opened = required.filter(kind => c.evidence.some(e => e.kind === kind && files[e.id])).length;
  const verified = required.filter(kind => c.evidence.some(e => e.kind === kind && reviews[e.id]?.decision === 'VERIFIED')).length;
  const optionalReviews = c.evidence.filter(e => ['DRIVER_LICENCE_BACK','OWNERSHIP_REVERSE','VEHICLE_USE_AUTHORIZATION'].includes(e.kind));
  const selectedFile = c.evidence.find(item => item.id === activeFile);
  const expiryRequired = selectedFile && ((EXPIRING_DOCUMENTS as readonly string[]).includes(selectedFile.kind)
    || selectedFile.kind === 'GOVERNMENT_ID_FRONT' && c.identityType !== 'NATIONAL_ID');
  const vehicleIssue = v ? selectionIssue(v, entry) : 'Vehicle details are missing.';
  const needsNewCheck = needsDocumentSelfieCheck(c);
  const currentFaceCheck = c.providerStatus === 'PASSED' && c.providerDecisionAt
    && Date.now() - Date.parse(c.providerDecisionAt) <= 7 * 86_400_000;
  const faceIssue = needsNewCheck ? 'The driver must complete a document and selfie check.'
    : currentFaceCheck ? null
    : !c.providerConfigured ? 'Live identity verification is unavailable. Connect Veriff before asking the driver to complete the check.'
    : c.providerStatus === 'PASSED' ? 'The live identity result has expired. Ask the driver to complete a fresh check.'
    : c.providerStatus === 'PENDING' ? 'The live identity result is pending. Refresh after Veriff finishes.'
    : 'The driver must pass the live identity check.';
  const maxSeats = entry ? entry.maxTotalSeats - 1 : 29;
  const verifiedSeats = Number(seats);
  const blockers = [
    vehicleIssue,
    faceIssue,
    ...evidenceIssues(c.evidence.map(e => ({ ...e, expiresAt: reviews[e.id]?.expiresAt ?? null })), c.identityType),
    verified < required.length || optionalReviews.some(item => reviews[item.id]?.decision !== 'VERIFIED') ? 'Verify each required file and submitted reverse or authorization page.' : null,
    opened < required.length ? `Open all required evidence (${opened}/${required.length} opened).` : null,
    REVIEW_CHECKS.some(([id]) => !checks[id]) ? 'Confirm each comparison below.' : null,
    !Number.isInteger(verifiedSeats) || verifiedSeats < (v?.capacity ?? 1) || verifiedSeats > maxSeats
      ? 'Confirm the installed passenger seats against the approved capacity and manufacturer specification.' : null,
  ].filter(Boolean);

  async function view(id: string) {
    if (busy || files[id]) return;
    const request = new AbortController();
    evidenceRequest.current = request;
    setBusy(id);
    setFileError('');
    try {
      const file = await api.get<{ contentType: string; data: string }>(
        `/v1/admin/drive/verification/${c.id}/evidence/${id}`,
        { cache: 'no-store', maxRetries: 0, signal: request.signal },
      );
      if (!alive.current || request.signal.aborted) return;
      if (!['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].includes(file.contentType)) {
        throw Error('Unsupported evidence type.');
      }
      const bytes = Uint8Array.from(atob(file.data), character => character.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: file.contentType }));
      urls.current.push(url);
      setFiles(current => ({ ...current, [id]: { url, contentType: file.contentType } }));
    } catch (error) {
      if (alive.current && !request.signal.aborted) setFileError(message(error));
    } finally {
      evidenceRequest.current = null;
      if (alive.current) setBusy('');
    }
  }

  function selectEvidence(id: string) {
    setActiveFile(id);
    setCheckNote(reviews[id]?.note ?? '');
    setCheckDate(reviews[id]?.expiresAt?.slice(0,10) ?? '');
    void view(id);
  }

  async function saveEvidence(decision: EvidenceReview['decision']) {
    if (!selectedFile || !files[selectedFile.id] || busy || checkNote.trim().length < 10) return;
    setBusy('evidence-review');
    setFileError('');
    const id = selectedFile.id;
    const body = { version: c.version, decision, note: checkNote,
      expiresAt: decision === 'VERIFIED' && checkDate ? checkDate+'T23:59:59.999Z' : null };
    const serialized = JSON.stringify({ id, ...body });
    if (writeKey.current?.body !== serialized) writeKey.current = { body: serialized, key: newId() };
    try {
      const result = await api.post<{review:EvidenceReview}>(`/v1/admin/drive/verification/${c.id}/evidence/${id}/review`, body,
        { idempotencyKey: writeKey.current.key, maxRetries: 0 });
      if (alive.current) {
        setReviews(previous => ({ ...previous, [id]: result.review }));
        setHistory(previous => [{ action: 'drive.verification.evidence.reviewed', createdAt: result.review.reviewedAt,
          actorUserId: null, metadata: { kind: selectedFile.kind, decision: result.review.decision, note: result.review.note } }, ...previous]);
      }
    } catch (cause) {
      if (alive.current) setFileError(message(cause));
    } finally { if (alive.current) setBusy(''); }
  }

  async function openContact() {
    if (busy) return;
    setBusy('contact');
    setContactError('');
    try {
      const data = await api.get<{email:string|null;phone:string|null}>(`/v1/admin/drive/verification/${c.id}/contact`, { maxRetries: 0 });
      if (alive.current) setContact(data);
    } catch (cause) {
      if (alive.current) setContactError(message(cause));
    } finally { if (alive.current) setBusy(''); }
  }

  async function review(decision: Decision) {
    if (busy || (decision === 'APPROVED' ? blockers.length : note.trim().length < 10)) return;
    setBusy('review');
    setDecisionError('');
    const body = {
      version: c.version,
      decision,
      note,
      checks,
      ...(decision === 'APPROVED' ? { verifiedPassengerSeats: verifiedSeats } : {}),
    };
    const serialized = JSON.stringify(body);
    if (writeKey.current?.body !== serialized) writeKey.current = { body: serialized, key: newId() };
    try {
      const result = await api.post<{ case: DriverVerificationCase }>(
        `/v1/admin/drive/verification/${c.id}/review`, body,
        { idempotencyKey: writeKey.current.key, maxRetries: 0 },
      );
      if (alive.current) onDecision(result.case);
    } catch (error) {
      if (alive.current) setDecisionError(message(error));
    } finally {
      if (alive.current) setBusy('');
      await reload();
    }
  }

  return (
    <article className="ov-case ov-driver-details">
      <aside className="ov-driver-profile" aria-label="Driver details">
        <div className="ov-driver-avatar">{c.status==='APPROVED' && c.evidence.find(item=>item.kind==='SELFIE_FRONT'&&files[item.id])
          ? <img alt="Approved driver profile" src={files[c.evidence.find(item=>item.kind==='SELFIE_FRONT')!.id]?.url}/>
          : <span aria-hidden="true">{c.displayName.trim().split(/\s+/).slice(0,2).map(part=>part[0]).join('').toUpperCase()}</span>}</div>
        <span className="ov-status">{statusLabel(c.status)}</span>
        <h3>{c.displayName}</h3>
        <dl><dt>Driver ID</dt><dd>{c.userId}</dd><dt>Registration authority</dt><dd>{v?.plateJurisdiction || 'Unavailable'}</dd><dt>Registration country</dt><dd>{DRIVE_COUNTRIES.find(country=>country.code===v?.registrationCountry)?.name || 'Unavailable'}</dd>
          <dt>Account standing</dt><dd>{c.accountStanding ? statusLabel(c.accountStanding) : 'Unavailable'}</dd></dl>
        {c.status==='APPROVED'&&c.evidence.some(item=>item.kind==='SELFIE_FRONT')&&<button type="button" disabled={Boolean(busy)} onClick={()=>selectEvidence(c.evidence.find(item=>item.kind==='SELFIE_FRONT')!.id)}>Open approved profile photo</button>}
        <details onToggle={event=>{if(!event.currentTarget.open)setContact(null);}}><summary>Authorized contact</summary>
          {contact ? <p>{contact.email ?? 'No verified email'}<br/>{contact.phone ?? 'No verified phone'}</p>
            : <button type="button" disabled={Boolean(busy)} onClick={()=>void openContact()}>Open verified BazID contact</button>}
          {contactError && <p role="alert">{contactError}</p>}
        </details>
        {awaitingReview(c)&&<a className="ov-decision-link" href="#ov-decision">Review application</a>}
      </aside>
      <div className="ov-driver-evidence">
      <header className="ov-case-header"><div><h3>Documents and photos</h3><p>{c.makeName} {c.modelName}{v ? ` · ${v.year} · ${DRIVER_CATEGORIES.find(category => category.id === v.rideClass)?.name ?? v.rideClass}` : ''}</p></div>{v&&<strong className="ov-plate">{v.plateNumber}</strong>}</header>

      <div className="ov-facts">
        <section>
          <h4>Registered vehicle</h4>
          <p>{entry?.trim ?? 'Factory trim needed'} · {paint?.name ?? 'Factory paint needed'}</p>
          {v && <p>{v.market} original market · {v.registrationCountry} registration · {v.capacity} passengers</p>}
          {minimumYear !== null && <p>Minimum model year {minimumYear}</p>}
          {entry && <p>{entry.powertrain} · {entry.maxTotalSeats} maximum total seats, including driver</p>}
          {entry?.sources.map(s => <a href={s.url} key={s.url} target="_blank" rel="noopener noreferrer">{s.title} ↗</a>)}
        </section>
        <section>
          <h4>{solution === 'DOCUMENT_SELFIE' ? 'Document and selfie check' : 'Live presence check'}</h4>
          <strong>{c.providerName || 'Veriff'} · {statusLabel(c.providerStatus)}</strong>
          <p>NINAuth · {statusLabel(c.ninStatus ?? 'NOT_CONFIGURED')}</p>
          <p>{c.identityType.replaceAll('_', ' ')} · {c.identityCountry}</p>
          {c.providerDecisionAt && <p>Result recorded <time dateTime={c.providerDecisionAt}>{new Date(c.providerDecisionAt).toLocaleString()}</time></p>}
          {faceIssue && <p>{faceIssue}</p>}
          {c.providerNotice && <p role="status">{c.providerNotice}</p>}
          {c.providerSessionId && (
            <>
              <code>Session {c.providerSessionId}</code>
              {c.providerPortalUrl && <a href={c.providerPortalUrl} target="_blank" rel="noopener noreferrer">Open Veriff reviewer portal ↗</a>}
            </>
          )}
        </section>
      </div>

      {awaitingReview(c) && v && (!entry || !paint) && (
        <section className="ov-catalog-needed">
          <h4>Factory details needed</h4>
          <p>If the options are missing, add the manufacturer-backed record. Use Request changes to ask the driver to select the exact trim and paint and resubmit.</p>
          <button type="button" aria-expanded={catalog} onClick={() => setCatalog(!catalog)}>
            {catalog ? 'Hide catalog editor' : 'Add verified factory options'}
          </button>
          {catalog && <CatalogEditor application={c} onSaved={reload} />}
        </section>
      )}

      <section className="ov-documents">
        <div className="ov-section-heading"><h4>Evidence checklist</h4><span role="status">{opened}/{required.length} required files opened</span></div>
        {fileError && <p className="ov-error" role="alert">{fileError}</p>}
        {['Documents and identity','Vehicle gallery'].map(group=><details key={group} open={group==='Documents and identity'}>
          <summary>{group}</summary><div className="ov-evidence-grid">
          {Array.from(new Set([...required,...c.evidence.map(item=>item.kind)])).filter(kind=>(VEHICLE_PHOTO_KINDS as readonly string[]).includes(kind)===(group==='Vehicle gallery')).map(kind=>{
            const item=c.evidence.find(e=>e.kind===kind);
            const review=item?reviews[item.id]:null;
            const expiry=review?.expiresAt ?? item?.expiresAt;
            const label=EVIDENCE_LABELS[kind];
            const state=expiry&&Date.parse(expiry)<=Date.now()?'Expired':review?reviewLabel[review.decision]:item?(item.id===activeFile?'Under review':'Submitted'):'Not submitted';
            return <section key={kind} className="ov-evidence">
              <h5>{label}</h5><p className="ov-evidence-state">{state}</p>
              {item&&<button type="button" aria-expanded={item.id===activeFile} disabled={Boolean(busy)} onClick={()=>selectEvidence(item.id)}>{busy===item.id?'Opening…':'Open privately'}</button>}
            </section>;
          })}</div>
        </details>)}
        {selectedFile&&<section className="ov-evidence-panel" aria-label={EVIDENCE_LABELS[selectedFile.kind]+' review'}>
          <div className="ov-section-heading"><h4>{EVIDENCE_LABELS[selectedFile.kind]}</h4><button type="button" onClick={()=>setActiveFile('')}>Close</button></div>
          <p>Submitted {new Date(selectedFile.createdAt).toLocaleString()}{selectedFile.capturedAt ? ' · Camera capture '+new Date(selectedFile.capturedAt).toLocaleString() : ''}</p>
          {files[selectedFile.id]&&(files[selectedFile.id]!.contentType==='application/pdf'
            ? <a href={files[selectedFile.id]!.url} target="_blank" rel="noopener noreferrer">Open complete PDF</a>
            : <a href={files[selectedFile.id]!.url} target="_blank" rel="noopener noreferrer"><img src={files[selectedFile.id]!.url} alt={EVIDENCE_LABELS[selectedFile.kind]}/></a>)}
          {reviews[selectedFile.id]&&<p><strong>{reviewLabel[reviews[selectedFile.id]!.decision]}</strong> · {reviews[selectedFile.id]!.note}</p>}
          {awaitingReview(c)&&files[selectedFile.id]&&<>
            {expiryRequired&&<label>Expiry shown on the document<input type="date" value={checkDate} onChange={e=>setCheckDate(e.target.value)}/></label>}
            <label>Review note<textarea value={checkNote} maxLength={500} onChange={e=>setCheckNote(e.target.value)} placeholder="Record clarity, matches and how validity was checked"/></label>
            <div className="ov-buttons">
              <button type="button" disabled={Boolean(busy)||checkNote.trim().length<10||Boolean(expiryRequired&&!checkDate)} onClick={()=>void saveEvidence('VERIFIED')}>Verify check</button>
              <button type="button" disabled={Boolean(busy)||checkNote.trim().length<10} onClick={()=>void saveEvidence('UPDATE_REQUIRED')}>Request update</button>
              <button type="button" disabled={Boolean(busy)||checkNote.trim().length<10} onClick={()=>void saveEvidence('REJECTED')}>Reject check</button>
            </div>
          </>}
        </section>}
      </section>
      <details><summary>Application activity</summary><p>Last updated {new Date(c.updatedAt).toLocaleString()}</p>{c.submittedAt&&<p>Submitted {new Date(c.submittedAt).toLocaleString()}</p>}
        <ul>{history.map((event,index)=><li key={event.createdAt+index}>
          {new Date(event.createdAt).toLocaleString()} · {event.metadata?.kind ? EVIDENCE_LABELS[event.metadata.kind as keyof typeof EVIDENCE_LABELS] : 'Application'} · {event.metadata?.decision ? statusLabel(event.metadata.decision) : event.action.endsWith('.submitted') ? 'Submitted' : 'Reviewed'}
          {event.metadata?.note && <p>{event.metadata.note}</p>}
        </li>)}</ul>
      </details>
      </div>
      <aside className="ov-driver-decision" aria-label="Verification summary">
      <h3>Verification summary</h3><p>{verified} of {required.length} required checks verified</p>
      {awaitingReview(c) && (
        <section className="ov-decision" id="ov-decision">
          <h4>Review decision</h4>
          <p>Application revision {c.version}. A new revision requires a fresh comparison.</p>
          {blockers.length > 0 && <div className="ov-blockers">
            <strong>Before you can approve</strong>
            <ul>{blockers.map(blocker => <li key={blocker}>{blocker}</li>)}</ul>
          </div>}
          {REVIEW_CHECKS.map(([id, text]) => <label key={id} className="ov-check">
            <input type="checkbox" checked={Boolean(checks[id])} onChange={e => setChecks(x => ({ ...x, [id]: e.target.checked }))} />
            <span>{text}</span>
          </label>)}
          <label>Installed passenger seats with belts, excluding the driver
            <input type="number" min={v?.capacity ?? 1} max={maxSeats} value={seats} onChange={e => setSeats(e.target.value)} />
          </label>
          <label>Review note
            <textarea maxLength={1000} value={note} onChange={e => setNote(e.target.value)}
              placeholder="Describe what needs correcting or why the application was rejected." />
          </label>
          <p>Request changes and Reject require a note of at least 10 characters.</p>
          <div className="ov-buttons">
            <button type="button" disabled={Boolean(busy) || blockers.length > 0} onClick={() => void review('APPROVED')}>Approve driver and vehicle</button>
            <button type="button" disabled={Boolean(busy) || note.trim().length < 10} onClick={() => void review('NEEDS_CHANGES')}>Request changes</button>
            <button type="button" disabled={Boolean(busy) || note.trim().length < 10} onClick={() => void review('REJECTED')}>Reject application</button>
          </div>
          {busy === 'review' && <p role="status">Saving decision…</p>}
          {decisionError && <p className="ov-error" role="alert">{decisionError}</p>}
        </section>
      )}
      {c.reviewNote && <p><strong>Latest review note</strong> {c.reviewNote}</p>}
      </aside>
    </article>
  );
}

function newId(){return typeof crypto!=='undefined'&&crypto.randomUUID?crypto.randomUUID():'pending-'+Date.now();}
function CatalogEditor({application:c,onSaved}:{application?:ReviewCase;onSaved:()=>Promise<void>}){const [make,setMake]=useState(c?.makeName||''),[model,setModel]=useState(c?.modelName||''),[year,setYear]=useState(c?.vehicle?.year||new Date().getFullYear()),[market,setMarket]=useState(c?.vehicle?.market||'US'),[trim,setTrim]=useState(''),[fuel,setFuel]=useState<VehicleCatalogEntry['powertrain']>('PETROL'),[body,setBody]=useState<VehicleCatalogEntry['body']>('SEDAN'),[seats,setSeats]=useState(5),[paints,setPaints]=useState<FactoryPaint[]>([{id:newId(),name:'',family:'grey',swatch:'#889099'}]),[source,setSource]=useState(''),[title,setTitle]=useState(''),[checked,setChecked]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),record=useRef('ops:'+newId());
 async function save(){if(busy)return;setBusy(true);setError('');setNotice('');try{const slug=(v:string)=>v.toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,42)||newId(),e:VehicleCatalogEntry={id:record.current,makeId:c?.vehicle?.makeId||'ops:'+slug(make),modelId:c?.vehicle?.modelId||'ops:'+slug(make)+'-'+slug(model),make,model,year,market,trim,powertrain:fuel,body,maxTotalSeats:seats,paints:paints.map(p=>({...p,id:slug(p.name)})),sources:[{url:source,title,checkedAt:new Date().toISOString().slice(0,10)}]};await api.post('/v1/admin/drive/vehicle-catalog',{entry:e,manufacturerEvidenceReviewed:checked},{maxRetries:0});setNotice('Verified options added. Ask the driver to select them and resubmit; this does not approve an application.');record.current='ops:'+newId();await onSaved();}catch(e){setError(message(e));}finally{setBusy(false);}}
 return <form className="ov-catalog-form" onSubmit={e=>{e.preventDefault();void save();}}><div className="ov-form-grid"><label>Make<input required maxLength={100} disabled={Boolean(c)} value={make} onChange={e=>setMake(e.target.value)}/></label><label>Model<input required maxLength={100} disabled={Boolean(c)} value={model} onChange={e=>setModel(e.target.value)}/></label><label>Actual model year<input type="number" min={1900} max={new Date().getFullYear()+1} disabled={Boolean(c)} value={year} onChange={e=>setYear(Number(e.target.value))}/></label><label>Original sales market<select disabled={Boolean(c)} value={market} onChange={e=>setMarket(e.target.value)}>{market.includes('-')&&<option value={market}>{market}</option>}{DRIVE_COUNTRIES.map(x=><option key={x.code} value={x.code}>{x.name}</option>)}</select></label><label>Exact trim / variant<input required maxLength={100} value={trim} onChange={e=>setTrim(e.target.value)}/></label><label>Powertrain<select value={fuel} onChange={e=>setFuel(e.target.value as typeof fuel)}>{['EV','PETROL','DIESEL','HYBRID','PHEV','OTHER'].map(x=><option key={x}>{x}</option>)}</select></label><label>Body style<select value={body} onChange={e=>setBody(e.target.value as typeof body)}>{['SEDAN','HATCHBACK','SUV','MPV','VAN'].map(x=><option key={x}>{x}</option>)}</select></label><label>Manufacturer maximum total seats · include driver<input required type="number" min={2} max={30} value={seats} onChange={e=>setSeats(Number(e.target.value))}/></label></div><h4>Paints for this exact variant</h4>{paints.map((p,i)=><fieldset key={p.id} className="ov-paint-row"><legend>Paint {i+1}</legend><label>Official paint name<input required maxLength={100} value={p.name} onChange={e=>setPaints(list=>list.map((x,n)=>n===i?{...x,name:e.target.value}:x))}/></label><label>Factory code · optional<input maxLength={30} value={p.code||''} onChange={e=>setPaints(list=>list.map((x,n)=>n===i?{...x,code:e.target.value}:x))}/></label><label>Colour family<select value={p.family} onChange={e=>setPaints(list=>list.map((x,n)=>n===i?{...x,family:e.target.value}:x))}>{['white','black','grey','silver','blue','red','green','brown','gold','yellow','orange','purple'].map(x=><option key={x}>{x}</option>)}</select></label><label>Approximate screen swatch<input type="color" value={p.swatch} onChange={e=>setPaints(list=>list.map((x,n)=>n===i?{...x,swatch:e.target.value}:x))}/></label><button type="button" disabled={paints.length===1} onClick={()=>setPaints(list=>list.filter((_,n)=>n!==i))}>Remove paint</button></fieldset>)}<button type="button" disabled={paints.length>=100} onClick={()=>setPaints(list=>[...list,{id:newId(),name:'',family:'grey',swatch:'#889099'}])}>Add paint</button><label>Official manufacturer / authorized market-distributor source URL<input type="url" required maxLength={1500} value={source} onChange={e=>setSource(e.target.value)}/></label><label>Source title and precise scope<input required minLength={8} maxLength={240} value={title} onChange={e=>setTitle(e.target.value)}/></label><label className="ov-check"><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)}/><span>I checked this exact model year, market, trim, powertrain, seating limit and paint list against the manufacturer source. I did not copy a make-wide palette or guess missing options.</span></label><button type="submit" disabled={busy||!checked}>{busy?'Adding…':'Add sourced catalog record'}</button>{error&&<p className="ov-error" role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}</form>;
}

/* BAZAARA_PLATFORM_SYNC_ACCESS_V1 */
