'use client';
import DriveVisualScope from '../../../packages/management-console/src/DriveVisualScope';
import AppConnections from '../../../packages/management-console/src/AppConnections';
import {useEffect,useRef,useState,useTransition, type ReactNode} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {AppsLoading} from './AppsLoading';
import {buildBazIdSignInUrl} from '@bazaara/bazid-client';
import {ConsoleIcon} from '../../../packages/management-console/src/ConsoleIcon';
import {SidebarToggle,useSidebarCollapse} from '../../../packages/management-console/src/SidebarToggle';
import {areas,concernedAppIds,sections} from '../../../packages/management-console/src/areas';
import {consoleRequest,useResource,useLink} from '../../../packages/management-console/src/client';
import AdminOverview, { adminBrandStyle, adminMoney } from './AdminOverview';
import { ADMIN_DIVISIONS, type AdminApplication } from '../../../packages/contracts/src/admin-portfolio';
import AdminFinance from './AdminFinance';
import {MonnifyCollections} from './MonnifyCollections';
import { AdminServicePolicies } from './AdminServicePolicies';
import { IncidentReports, IntegrationStatus, LedgerRevenue, NotificationReport, RegionalSettings } from './AdminServiceReports';
import { CommissionPolicies, CompanyAnalytics, ServiceQueues, exportAdminCsv } from './AdminInsights';
import { Monitoring, ReviewQueue, WorkspaceTool } from './WorkspaceTools';
import { SupportOversight } from "./SupportOversight";
import AppearancePanel from './AppearancePanel';
import DriveOfferPolicyPanel from './DriveOfferPolicyPanel';
import brand from './admin-brand-mark.png';
import {registry} from '../../operations-web/lib/app-registry';

function OpsLink({path='/',children}:{path?:string;children:React.ReactNode}){const href=useLink('operations',3002,path);return href?<a className="button secondary" href={href}>{children} ↗</a>:<span className="muted">Configure the Operations URL</span>;}
function Status({resource}:{resource:ReturnType<typeof useResource>}){return <>{resource.loading?<p role="status" className="console-loading">Loading authorized platform data…</p>:null}{resource.error?<div className="notice" role="alert"><strong>Data unavailable</strong><p>{resource.error}</p><button onClick={resource.refresh}>Retry connection</button></div>:null}</>;}
function Table({head,rows}:{head:string[];rows:React.ReactNode[][]}){return <div className="table-scroll"><table><thead><tr>{head.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((row,i)=><tr key={i}>{row.map((v,j)=><td key={j}>{v??'—'}</td>)}</tr>)}</tbody></table>{!rows.length?<p className="empty">No records returned in this view.</p>:null}</div>;}
function IdentityGovernance(){
 const resource=useResource<{providers:{ninStatus:string;faceStatus:string};outcomes:Array<{status:string;count:number}>}>('drive-governance');
 const data=resource.data;
 const queue=useResource<{queues:Array<{type:string;states:Array<{status:string;count:number}>}>}>('workspace/identity');
 return <><section className="panel"><h2>Verification queue</h2><Status resource={queue}/>
 <Table head={['Applicant type','Status','Applications']} rows={(queue.data?.queues ?? []).flatMap(group=>group.states.map(row=>[group.type,row.status,row.count]))}/>
 <div className="console-links"><OpsLink path="/drive/verification">Open Drive verification</OpsLink> <OpsLink path="/businesses">Open merchant verification</OpsLink></div>
 </section><DriveVisualScope><Status resource={resource}/>{data&&<><section className="panel" data-drive-brand-title><h2>Drive verification providers</h2><dl>
 <dt>NINAuth</dt><dd>{data.providers.ninStatus.replaceAll("_"," ")}</dd>
 <dt>Veriff Document + Selfie</dt><dd>{data.providers.faceStatus.replaceAll("_"," ")}</dd>
 </dl><p>Configuration shows whether the integration can accept requests. Individual provider decisions appear below.</p></section>
 <section className="panel"><h2>Provider outcomes for applications submitted in the last 30 days</h2>
 <Table head={["Latest provider status","Applications"]} rows={data.outcomes.map(row=>[row.status.replaceAll("_"," "),row.count])}/>
 </section></>}</DriveVisualScope></>;
}
function Apps() {
 const [query,setQuery]=useState('');
 const [division,setDivision]=useState('');
 const [scope,setScope]=useState('approved');
 const filters=new URLSearchParams();
 if(division)filters.set('division',division);
 if(scope)filters.set('launchScope',scope);
 const directory=useResource<{applications:AdminApplication[]}>('admin/applications?'+filters);
 const needle=query.trim().toLowerCase();
 const apps=(directory.data?.applications ?? []).filter(app=>(app.name+' '+app.id).toLowerCase().includes(needle));
 return <>
  <div className="toolbar">
    <label>Search apps<input value={query} onChange={event=>setQuery(event.target.value)} type="search" maxLength={100}/></label>
    <label>Division<select value={division} onChange={event=>setDivision(event.target.value)}><option value="">All divisions</option>
      {ADMIN_DIVISIONS.map(group=><option key={group.id} value={group.id}>{group.name}</option>)}</select></label>
    <label>Portfolio<select value={scope} onChange={event=>setScope(event.target.value)}><option value="approved">Launch apps</option><option value="">All apps</option><option value="reserved">Reserved apps</option></select></label>
    <a href="/appearance">App appearance</a>
  </div>
  <Status resource={directory}/>
  {ADMIN_DIVISIONS.map(group=>{
   const entries=apps.filter(app=>app.division===group.id);
   if(!entries.length)return null;
   return <section key={group.id} className="panel admin-directory-section" data-admin-division={group.id}><h2>{group.name}</h2><div className="app-grid">{entries.map(({id,name,icon,launchScope})=>{
     const specialistId=id==='drive-driver'?'drive':id==='premium-analytics'?'analytics':id;
     const app=registry.find(entry=>entry.id===specialistId);
     const reserved=launchScope==='reserved';
     return <article className="panel admin-directory-card" key={id} id={id} style={adminBrandStyle(id)}>
       <div className="card-heading"><span className="app-icon admin-directory-icon"><ConsoleIcon name={icon}/></span>
         {reserved && <span className="badge">Reserved</span>}</div>
       <h3>{name}</h3><p>{app?.description}</p>
       {!reserved && <div className="admin-directory-actions">
         <a href="/appearance">App appearance</a>
         {concernedAppIds.has(specialistId)&&<OpsLink path={'/apps/'+specialistId}>Operations record</OpsLink>}
       </div>}
     </article>;
   })}</div></section>;
  })}
  {directory.data && !apps.length && <p>No apps match your search.</p>}
 </>;
}
function Operations(){return <><p className="muted">{areas.length} operational areas · {concernedAppIds.size} apps</p><div className="app-grid">{areas.map(area=><article className="panel" key={area.id}><span className="eyebrow">{area.apps.length} APPS</span><h2>{area.name}</h2><p>{area.responsibilities}</p><p className="muted">{area.apps.map(id=>registry.find(a=>a.id===id)?.name||id).join(' · ')}</p><OpsLink path={'/areas/'+area.id}>Open area</OpsLink></article>)}</div></>;}
function Staff(){const resource=useResource('admin/staff');const [query,setQuery]=useState('');const users=useResource('users?limit=50&q='+encodeURIComponent(query));const [user,setUser]=useState('');const [pending,setPending]=useState(false);const [notice,setNotice]=useState('');
 async function revoke(key:string){
  if(!user||!confirm('Revoke '+key+' from the selected employee?'))return;
  setPending(true);setNotice('');
  try{await consoleRequest('roles/'+encodeURIComponent(user)+'/'+encodeURIComponent(key),{method:'DELETE'});setNotice('Role revoked.');}
  catch(error){setNotice(error instanceof Error ? error.message : 'Could not revoke the role.');}
  finally{resource.refresh();users.refresh();setPending(false);}
 }
 const employee=resource.data?.employees?.find((e:any)=>e.userId===user);return <section className="panel"><h2>Employees and existing roles</h2><p>Roles are enforced by the platform. Sign-in does not automatically grant Admin privileges.</p><Status resource={resource}/><Status resource={users}/><div className="toolbar"><label>Find BazID account<input type="search" value={query} maxLength={200} onChange={e=>{setQuery(e.target.value);setUser('');}}/></label><label>Account<select aria-label="Account" value={user} onChange={e=>setUser(e.target.value)}><option value="">Choose employee</option>{(users.data?.users||[]).map((u:any)=><option key={u.userId} value={u.userId}>{u.displayName||u.email||u.userId}</option>)}</select></label><a href="#staff-access-requests">Open staff access requests</a></div>{notice?<p role="status" className="notice">{notice}</p>:null}<h3>Selected employee roles</h3>{(employee?.roles||[]).map((r:any)=><div className="list-row" key={r.roleKey}><span>{r.roleName}</span><button disabled={pending||!resource.data||!users.data} onClick={()=>void revoke(r.roleKey)}>Review revocation</button></div>)}<h3>Role permissions</h3>{(resource.data?.roles||[]).map((r:any)=><details key={r.key}><summary>{r.name}</summary><p>{r.description}</p><p className="muted">{r.permissions.join(' · ')}</p></details>)}</section>;}
function Reviews(){const businesses=useResource('businesses');const finance=useResource('admin/settlements');return <><section className="panel"><h2>Business review queue</h2><Status resource={businesses}/><Table head={['Business','Status','Verification']} rows={(businesses.data?.organizations||[]).filter((b:any)=>b.status!=='ACTIVE'||b.verification?.status!=='VERIFIED').map((b:any)=>[b.displayName||b.name,b.status,b.verification?.status])}/><OpsLink path="/businesses">Open merchant decisions</OpsLink></section><section className="panel"><h2>Settlement review</h2><Status resource={finance}/><Table head={['Reference','Status','Net']} rows={(finance.data?.settlements||[]).filter((s:any)=>!['PAID','SETTLED'].includes(s.status)).map((s:any)=>[s.reference,s.status,adminMoney(s.netMinor,s.currency)])}/><OpsLink path="/pay">Review settlements</OpsLink></section></>;}
function Policies(){
 const resource=useResource<{region:string;currency:string;timezone:string;flags:Array<{key:string;description:string|null;enabled:boolean}>}>('admin/remote-config');
 return <section className="panel"><h2>Remote Config</h2><p>Save a policy draft and send it to Review centre. Approved changes apply through the feature flag service.</p>
 <Status resource={resource}/>{resource.data && <p>{resource.data.region} · {resource.data.currency} · {resource.data.timezone}</p>}<Table head={['Feature','Description','Availability']} rows={(resource.data?.flags||[]).map(flag=>[
   flag.key,flag.description,flag.enabled?'On':'Off',
 ])}/></section>;
}
function Audit(){
 const [query,setQuery]=useState('');
 const [action,setAction]=useState('');
 const [from,setFrom]=useState('');
 const [to,setTo]=useState('');
 const [selected,setSelected]=useState('');
 const [page,setPage]=useState(1);
 const filters=new URLSearchParams({page:String(page),q:query,action});
 if(from)filters.set('from',from);
 if(to)filters.set('to',to);
 const resource=useResource('admin/audit-logs?'+filters);
 function resetPage(){setSelected('');setPage(1);}
 const logs=resource.data?.logs ?? [];
 const detail=logs.find((log:any)=>log.id===selected);
 return <div className="admin-workspace-grid"><section className="panel"><h2>Audit records</h2><div className="toolbar">
   <label>Search audit records<input maxLength={200} value={query} onChange={event=>{setQuery(event.target.value);resetPage();}}/></label>
   <label>Action<input maxLength={120} value={action} onChange={event=>{setAction(event.target.value);resetPage();}}/></label>
   <label>From (WAT)<input type="date" value={from} onChange={event=>{setFrom(event.target.value);resetPage();}}/></label>
   <label>Through (WAT)<input type="date" value={to} onChange={event=>{setTo(event.target.value);resetPage();}}/></label>
   <button disabled={!logs.length} onClick={()=>exportAdminCsv('Bazaara-Admin-Audit.csv',[
     ['Time (UTC)','Actor','Action','Resource','Reference'],
     ...logs.map((log:any)=>[log.createdAt,log.actor?.displayName || log.actor?.id,log.action,log.resourceType,log.resourceId]),
   ])}>Export current page</button>
 </div><Status resource={resource}/><Table head={['Activity','Actor','Time (WAT)']} rows={logs.map((log:any)=>[
   <button key={log.id} className="secondary" onClick={()=>setSelected(log.id)}>{log.action}</button>,
   log.actor?.displayName || log.actor?.id || 'System',
   new Date(log.createdAt).toLocaleString('en-NG',{timeZone:'Africa/Lagos'}),
 ])}/>{resource.data&&(resource.data.total>resource.data.limit||page>1)&&<div className="admin-pagination">
   <button type="button" className="secondary" onClick={()=>{setPage(page-1);setSelected('');}} disabled={page<=1}>Previous</button>
   <span>Page {page} · {resource.data.total} records</span>
   <button type="button" className="secondary" onClick={()=>{setPage(page+1);setSelected('');}} disabled={page*resource.data.limit>=resource.data.total||page>=1000}>Next</button>
 </div>}</section>
 <section className="panel"><h2>Change detail</h2>{detail?<><dl><dt>Resource</dt><dd>{detail.resourceType}</dd>
  <dt>Reference</dt><dd>{detail.resourceId || '—'}</dd><dt>Request ID</dt><dd>{detail.requestId || '—'}</dd>
  <dt>Version</dt><dd>{detail.metadata?.version ?? detail.metadata?.toVersion ?? '—'}</dd><dt>Market</dt><dd>{detail.metadata?.market || '—'}</dd></dl>
 </>:<p>Select an audit record to inspect its details.</p>}</section></div>;
}
function Settings(){const bazid=useLink('bazid',3004);return <><AppConnections catalogue={registry}/><section className="panel"><h2>Workspace connections</h2><p>Admin and Operations use the same Platform API and BazID employee session. Each action retains its existing server permission.</p><div className="link-list"><OpsLink>Operations · 3002</OpsLink>{bazid?<a href={bazid}>BazID account · 3004 ↗</a>:null}<a href="/analytics">Company Analytics · inside Admin</a></div><h3>Setup</h3><p>Use the same hostname for local apps and sign in through BazID. Production deployments need explicit app URLs, a trusted public console origin, API origin and the API origin allow-list.</p></section><IntegrationStatus/><RegionalSettings/></>;}
const navigationGroups = [
  { id: 'workspace', title: 'Workspace', ids: ['', 'apps', 'operations', 'analytics', 'finance'] },
  { id: 'governance', title: 'Governance', ids: ['staff', 'verification', 'approvals', 'policies', 'appearance', 'audit'] },
  { id: 'platform', title: 'Platform', ids: ['settings', 'website', 'development', 'deployment', 'monitoring', 'announcements', 'media'] },
];

const icons: Record<string, string> = {
  '': 'overview', apps: 'apps', operations: 'areas', analytics: 'reports', finance: 'payments',
  staff: 'social', verification: 'identity', approvals: 'work', policies: 'settings',
  appearance: 'creation', audit: 'audit', settings: 'settings', website: 'monitor',
  development: 'work', deployment: 'distribution', monitoring: 'reports',
  announcements: 'communication', media: 'storage',
};

const descriptions: Record<string, string> = {
  '': 'Track commerce performance, operational priorities and decisions across Bazaara.',
  apps: 'Explore the app portfolio and approved launch scope.',
  operations: 'Oversee service queues, checkout recovery and operational teams.',
  analytics: 'Measure growth, commerce and service performance.',
  finance: 'Review settlements, commissions and wallet activity.',
  staff: 'Manage employee roles and service permissions.',
  verification: 'Review provider readiness and verification outcomes.',
  approvals: 'Compare proposed changes and review decisions.',
  policies: 'Review policies and manage feature availability.',
  appearance: 'Manage app appearance by market and application.',
  audit: 'Inspect employee activity and platform changes.',
  settings: 'Review service connections and workspace settings.',
  website: 'Draft, review and publish public website content.',
  development: 'Review proposed changes, build checks and test previews.',
  deployment: 'Manage release approvals and verified rollouts.',
  monitoring: 'Check platform health and manage incidents.',
  announcements: 'Schedule and review service updates.',
  media: 'Review images for approved brand and content surfaces.',
};

const views: Record<string, ReactNode> = {
  '': <AdminOverview/>, apps: <Apps/>, operations: <><SupportOversight/><ServiceQueues/><Operations/></>,
  analytics: <CompanyAnalytics/>, finance: <><AdminFinance/><MonnifyCollections/><LedgerRevenue/><AdminServicePolicies/><CommissionPolicies/><div id="food-commission-reviews"><WorkspaceTool kind="commission"/></div></>,
  staff: <><Staff/><div id="staff-access-requests"><WorkspaceTool kind="access"/></div></>,
  verification: <IdentityGovernance/>, approvals: <><ReviewQueue/><Reviews/></>,
  policies: <><Policies/><WorkspaceTool kind="policy"/><DriveOfferPolicyPanel/></>,
  appearance: <AppearancePanel/>, audit: <Audit/>, settings: <Settings/>,
  website: <><WorkspaceTool kind="website"/><WorkspaceTool kind="knowledge"/></>, development: <WorkspaceTool kind="development"/>,
  deployment: <WorkspaceTool kind="release"/>, monitoring: <><Monitoring/><IncidentReports/></>,
  announcements: <><WorkspaceTool kind="announcement"/><NotificationReport/></>, media: <WorkspaceTool kind="media"/>,
};

function WorkspaceBrand() {
  return <Link href="/" className="admin-workspace-brand" aria-label="Bazaara Admin home">
    <span className="admin-workspace-logo"><img src={brand.src} alt="" width={27} height={27}/></span>
    <span className="admin-workspace-wordmark"><strong>Bazaara</strong><small>Admin</small></span>
  </Link>;
}

function PageSearch({ navigate, dialog }: {
  navigate: (id: string) => void;
  dialog: React.RefObject<HTMLDialogElement | null>;
}) {
  const [query, setQuery] = useState('');
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const results = sections.filter(([id, label]) => words.every(word =>
    (label + ' ' + id + ' ' + descriptions[id]).toLowerCase().includes(word)));
  return <dialog ref={dialog} className="admin-page-search console-command-dialog" aria-labelledby="admin-search-title" onClose={() => setQuery('')}>
    <div className="admin-search-heading">
      <h2 id="admin-search-title">Go to a page</h2>
      <button type="button" aria-label="Close search" onClick={() => dialog.current?.close()}><ConsoleIcon name="close" size={18}/></button>
    </div>
    <form onSubmit={event => {
      event.preventDefault();
      if (results[0]) { dialog.current?.close(); navigate(results[0][0]); }
    }}>
      <input autoFocus type="search" aria-label="Find an Admin page" placeholder="Search pages…" value={query} onChange={event => setQuery(event.target.value)}/>
    </form>
    <div className="admin-search-results">
      {results.map(([id, name]) => <Link key={id} href={'/' + id} onNavigate={event => {
        event.preventDefault();
        dialog.current?.close();
        navigate(id);
      }}><ConsoleIcon name={icons[id]} size={18}/><span>{name}</span><ConsoleIcon name="arrow" size={16}/></Link>)}
      {results.length === 0 && <p role="status">No matching pages.</p>}
    </div>
  </dialog>;
}

export default function AdminConsole({ section }: { section: string }) {
  const { collapsed, toggle } = useSidebarCollapse('bazaara.admin.sidebar');
  const session = useResource<{ user: { id: string; displayName?: string } }>('admin/session');
  const identity = session.data?.user;
  const router = useRouter();
  const [isNavigating, startNavigation] = useTransition();
  const [destination, setDestination] = useState('');
  const drawer = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLDialogElement>(null);
  const account = useLink('bazid', 3004);
  const operations = useLink('operations', 3002);
  const signIn = account ? buildBazIdSignInUrl({ bazIdBaseUrl: account, returnTo: window.location.href }) : '';
  const current = isNavigating && destination === 'apps' ? destination : section;
  const label = sections.find(([id]) => id === current)?.[1] ?? 'Executive overview';
  const group = navigationGroups.find(({ ids }) => ids.includes(current));
  const appsLoading = current === 'apps' && (section !== current || session.loading);

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && !event.repeat) {
        event.preventDefault();
        drawer.current?.close();
        if (!search.current?.open) search.current?.showModal();
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);

  function navigate(id: string) {
    drawer.current?.close();
    setDestination(id);
    startNavigation(() => router.push('/' + id));
    document.getElementById('admin-main')?.focus({ preventScroll: true });
  }

  function navigation({ mobile = false } = {}) {
    return <div className="console-sidebar-scroll">
      <nav className="console-primary-nav" aria-label="Admin navigation">
        {navigationGroups.map(group => <div className="admin-nav-group" data-nav-group={group.id} key={group.id}>
          <span className="console-nav-caption" id={`${mobile ? 'drawer' : 'sidebar'}-${group.id}`}>{group.title}</span>
          <ul aria-labelledby={`${mobile ? 'drawer' : 'sidebar'}-${group.id}`}>
            {group.ids.map(id => {
              const name = sections.find(([key]) => key === id)?.[1];
              return <li key={id}><Link href={'/' + id} title={name} aria-label={name}
                aria-current={id === current ? 'page' : undefined}
                onNavigate={event => { event.preventDefault(); navigate(id); }}>
                <span className="admin-nav-icon"><ConsoleIcon name={icons[id]} size={17}/></span>
                <span className="admin-nav-label">{name}</span>
              </Link></li>;
            })}
          </ul>
        </div>)}
      </nav>
    </div>;
  }

  const operationsLink = operations && <div className="admin-sidebar-footer">
    <a className="console-switch-workspace" href={operations} title="Operations workspace" aria-label="Operations workspace">
      <ConsoleIcon name="areas" size={18}/><span>Operations workspace</span><ConsoleIcon name="external" size={14}/>
    </a>
  </div>;
  const displayName = identity?.displayName?.trim() || 'Employee';
  const initials = displayName.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
  return <div className={'admin-shell console-modern console-admin' + (collapsed ? ' console-sidebar-collapsed' : '')}>
    <a className="console-skip" href="#admin-main">Skip to content</a>
    <aside id="admin-sidebar" className="console-sidebar" aria-label="Admin sidebar">
      <div className="admin-sidebar-controls">
        <WorkspaceBrand/>
        <SidebarToggle collapsed={collapsed} onToggle={toggle} controls="admin-sidebar"/>
      </div>
      {navigation()}
      {operationsLink}
    </aside>
    <div className="console-body">
      <header className="console-topbar admin-topbar">
        <button type="button" className="console-menu-button admin-mobile-menu" aria-label="Open navigation" aria-haspopup="dialog" aria-controls="admin-navigation-drawer" onClick={() => drawer.current?.showModal()}>
          <ConsoleIcon name="menu" size={20}/>
        </button>
        <div className="admin-breadcrumb" data-nav-group={group?.id}>
          <span className="admin-topbar-icon"><ConsoleIcon name={icons[current]} size={21}/></span>
          <div className="admin-location"><span>{group?.title}</span><strong title={label}>{label}</strong></div>
        </div>
        <button type="button" className="admin-search-trigger" aria-label="Search Admin pages" aria-keyshortcuts="Control+k Meta+k" aria-haspopup="dialog" onClick={() => search.current?.showModal()}>
          <ConsoleIcon name="search" size={17}/><span>Search pages</span><kbd>Ctrl K</kbd>
        </button>
        {identity && <div className="admin-account" title={displayName}>
          <span className="admin-avatar" aria-hidden="true">{initials}</span>
          <span className="admin-account-name">{displayName}</span>
        </div>}
      </header>
      <main id="admin-main" tabIndex={-1}>
        <div className={current ? 'console-page-heading admin-section-heading' : 'console-page-heading admin-executive-hero'}>
          <div>
            <h1>{label}</h1>
            <p>{descriptions[current]}</p>
            {!current && operations && <a className="admin-hero-link" href={operations}>Operations oversight <ConsoleIcon name="external" size={14}/></a>}
          </div>
          {!current && <div className="admin-hero-emblem" aria-hidden="true"><img className="admin-hero-mark" src={brand.src} width={92} height={92} alt=""/></div>}
        </div>
        {!appsLoading && <Status resource={session}/>}
        {appsLoading ? <AppsLoading/> : session.loading ? null : identity ? <div className="admin-page-content" key={section}>{views[section]}</div> :
          <section className="panel console-sign-in"><ConsoleIcon name="identity" size={30}/><h2>Authorized employee sign-in</h2>
            <p>Sign in with a BazID account that has company management access.</p>
            {signIn ? <a className="button" href={signIn}>Sign in with BazID <ConsoleIcon name="external" size={14}/></a> : <p>Configure the deployed BazID URL.</p>}
          </section>}
      </main>
    </div>
    <dialog id="admin-navigation-drawer" ref={drawer} className="console-mobile-drawer console-modern admin-navigation-drawer" aria-label="Admin navigation menu">
      <div className="admin-sidebar-controls"><WorkspaceBrand/>
        <button className="console-drawer-close" aria-label="Close navigation" onClick={() => drawer.current?.close()}><ConsoleIcon name="close"/></button>
      </div>
      {navigation({ mobile: true })}
      {operationsLink}
    </dialog>
    <PageSearch dialog={search} navigate={navigate}/>
  </div>;
}
