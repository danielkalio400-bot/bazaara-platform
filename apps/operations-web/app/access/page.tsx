'use client';
import {useSyncEffect,useSyncReload} from '../../../../packages/platform-sync/src/react';
const SYNC_TOPICS=["account","access","notifications","drive.verification","drive.catalog","drive.rides","drive.location","drive.account","commerce.orders","commerce.catalog","commerce.account","food.orders","food.catalog","wallet","logistics","business","support","pharmacy","platform"];


import {useCallback,useEffect,useMemo,useState} from 'react';
import {ConsoleRequestError,consoleRequest,useLink} from '../../../../packages/management-console/src/client';
import {OpsShell} from '../components/OpsShell';
import './staff-access.css';

type Role={id:string;key:string;name:string;description:string|null;permissions:string[]};
type AssignedRole={assignmentId:string;roleKey:string;roleName:string};
type Employee={userId:string;displayName:string|null;email:string|null;status:string;roles:AssignedRole[];verificationLevel?:string};
type Access={roles:Role[];employees:Employee[]};
type Resource<T>={data:T|null;loading:boolean;error:ConsoleRequestError|null;refresh:()=>void};
type Change={userId:string;userName:string;roleKey:string;roleName:string;remove:boolean};
const identity=(user:Employee)=>user.displayName||user.email||user.userId;
function validEmployee(user:any):boolean{return user&&typeof user.userId==='string'&&typeof user.status==='string'&&Array.isArray(user.roles)&&user.roles.every((role:any)=>typeof role.assignmentId==='string'&&typeof role.roleKey==='string'&&typeof role.roleName==='string');}
function accessResponse(value:any):Access{
 if(!Array.isArray(value?.roles)||!Array.isArray(value?.employees)||!value.employees.every(validEmployee)||!value.roles.every((role:any)=>typeof role.key==='string'&&typeof role.name==='string'&&Array.isArray(role.permissions)&&role.permissions.every((p:any)=>typeof p==='string')))throw new Error('The staff service returned an incomplete response. Check that the Platform API is current.');
 return value;
}
function directoryResponse(value:any):Employee[]{if(!Array.isArray(value?.users)||!value.users.every(validEmployee))throw new Error('The BazID directory returned an incomplete response. Retry or check the Platform API.');return value.users;}
function useStaffResource<T>(path:string|null,decode:(value:any)=>T):Resource<T>{
 const [version,setVersion]=useState(0);
 const [state,setState]=useState<{path:string|null;version:number;data:T|null;loading:boolean;error:ConsoleRequestError|null}>({path,version:0,data:null,loading:!!path,error:null});
 useSyncEffect(()=>{const controller=new AbortController();setState({path,version,data:null,loading:!!path,error:null});
  if(path)consoleRequest(path,{signal:controller.signal}).then(decode).then(data=>{if(!controller.signal.aborted)setState({path,version,data,loading:false,error:null});}).catch(cause=>{if(!controller.signal.aborted)setState({path,version,data:null,loading:false,error:cause instanceof ConsoleRequestError?cause:new ConsoleRequestError(cause instanceof Error?cause.message:'Could not load staff access.',502)});});
  return()=>controller.abort();
 },[path,decode,version],SYNC_TOPICS);
 const refresh=useCallback(()=>setVersion(value=>value+1),[]);
 return {...(state.path===path&&state.version===version?state:{data:null,loading:!!path,error:null}),refresh};
}
function ResourceStatus({resource,label,signIn}:{resource:Resource<any>;label:string;signIn:string}){
 if(resource.loading)return <p className="staff-loading" role="status">Loading {label}…</p>;
 if(!resource.error)return null;
 const status=resource.error.status;
 return <div className="staff-error" role="alert"><strong>{status===401?'Sign in to manage staff':status===403?'Staff access permission required':`Could not load ${label}`}</strong><p>{resource.error.message}</p>{status===403?<p>Ask an authorized administrator for the staff-management permission. Signing in alone does not grant employee access.</p>:status===401?<p>Use the same hostname for BazID and Operations so your employee session is shared.</p>:null}<div>{status===401&&signIn?<a href={signIn}>Sign in with BazID ↗</a>:null}<button type="button" onClick={resource.refresh}>Retry {label}</button></div></div>;
}
export default function OperationsAccessPage(){
 const access=useStaffResource('access',accessResponse);
 const [view,setView]=useState<'employees'|'directory'>('employees');
 const [query,setQuery]=useState('');const [directoryQuery,setDirectoryQuery]=useState('');
 useEffect(()=>{const timer=setTimeout(()=>setDirectoryQuery(query.trim()),250);return()=>clearTimeout(timer);},[query]);
 const users=useStaffResource(view==='directory'?'users?limit=50&q='+encodeURIComponent(directoryQuery):null,directoryResponse);
 const [selectedUser,setSelectedUser]=useState('');const [selectedRole,setSelectedRole]=useState('');
 const [review,setReview]=useState<Change|null>(null);const [busy,setBusy]=useState(false);const [notice,setNotice]=useState('');const [mutationError,setMutationError]=useState('');
 const signIn=useLink('bazid',3004,'/bazid/sign-in');
 const roles=access.data?.roles||[];const employees=access.data?.employees||[];
 useEffect(()=>{if(access.data)setSelectedRole(current=>roles.some(role=>role.key===current)?current:roles.find(role=>role.key!=='platform.operations.admin')?.key||roles[0]?.key||'');},[access.data]);
 const rows=useMemo(()=>{const term=query.trim().toLowerCase();return view==='directory'?(users.data||[]):employees.filter(user=>`${identity(user)} ${user.email||''} ${user.userId} ${user.roles.map(role=>role.roleName).join(' ')}`.toLowerCase().includes(term));},[view,query,users.data,access.data]);
 const selected=useMemo(()=>{const map=new Map((users.data||[]).map(user=>[user.userId,user]));employees.forEach(user=>map.set(user.userId,user));return map.get(selectedUser)||null;},[selectedUser,users.data,access.data]);
 const chosenRole=roles.find(role=>role.key===selectedRole);const hasRole=!!selected?.roles.some(role=>role.roleKey===selectedRole);
 const canEdit=!!access.data&&!access.loading&&!access.error&&!busy;
 function switchView(next:'employees'|'directory'){setView(next);setQuery('');setDirectoryQuery('');setSelectedUser('');setReview(null);}
 function refresh(){access.refresh();if(view==='directory')users.refresh();setReview(null);}
 function prepare(roleKey:string,remove=false){if(!selected||!canEdit)return;const role=roles.find(item=>item.key===roleKey);if(!role)return;if(!remove&&(selected.status!=='ACTIVE'||selected.roles.some(item=>item.roleKey===roleKey)))return;setReview({userId:selected.userId,userName:identity(selected),roleKey,roleName:role.name,remove});setMutationError('');setNotice('');}
 async function confirmChange(){
  if(!review||!canEdit)return;const change=review;setBusy(true);setMutationError('');setNotice('');
  try{const result=await consoleRequest<{actionState?:string}>('roles/'+encodeURIComponent(change.userId)+(change.remove?'/'+encodeURIComponent(change.roleKey):''),{method:change.remove?'DELETE':'POST',...(change.remove?{}:{body:JSON.stringify({roleKey:change.roleKey})})});
   setNotice(result.actionState==='ALREADY_DONE'?'The requested role change was already applied.':`${change.roleName} ${change.remove?'revoked from':'granted to'} ${change.userName}. The platform recorded the access change.`);
   setReview(null);access.refresh();if(view==='directory')users.refresh();
  }catch(cause){setMutationError(cause instanceof Error?cause.message:'The role change could not be completed.');setReview(null);access.refresh();if(view==='directory')users.refresh();}finally{setBusy(false);}
 }
 const listResource=view==='employees'?access:users;
 const waitingForSearch=view==='directory'&&query.trim()!==directoryQuery;
 return <OpsShell active="/access"><main className="ops-reset-main staff-access-page">
  <section className="staff-heading"><div><h1>Staff & permissions</h1><p>Manage employee access to Operations.</p></div><div className="staff-heading-actions"><a href="/audit?action=operations.role.">View access audit ↗</a><button type="button" onClick={refresh} disabled={busy}>Refresh</button></div></section>
  <div className="staff-summary"><span><strong>{access.data?employees.length:'—'}</strong>Assigned employees</span><span><strong>{access.data?roles.length:'—'}</strong>Role presets</span><span><strong>{access.loading?'Checking':access.error?'Offline':'Ready'}</strong>Staff service</span></div>
  <ResourceStatus resource={access} label="staff access" signIn={signIn}/>
  {notice?<p className="staff-notice" role="status">{notice}</p>:null}{mutationError?<p className="staff-error" role="alert">{mutationError}</p>:null}
  <div className="staff-columns"><section className="staff-panel"><div className="staff-panel-heading"><h2>{view==='employees'?'Employees':'Add staff from BazID'}</h2><p>{view==='employees'?'People with an assigned Operations role.':'Find an existing BazID account, then review a role before granting access.'}</p></div>
   <div className="staff-views" role="group" aria-label="Staff lists"><button type="button" aria-pressed={view==='employees'} disabled={busy} onClick={()=>switchView('employees')}>Employees</button><button type="button" aria-pressed={view==='directory'} disabled={busy||!access.data} onClick={()=>switchView('directory')}>Add staff</button></div>
   <label className="staff-search">{view==='employees'?'Search employees':'Search BazID users'}<input type="search" maxLength={200} value={query} disabled={busy} onChange={event=>{setQuery(event.target.value);setSelectedUser('');setReview(null);}} placeholder="Name, email, user ID or role"/></label>
   {view==='directory'?<ResourceStatus resource={users} label="BazID directory" signIn={signIn}/>:null}
   <div className="staff-employee-list">{!listResource.loading&&!listResource.error&&!waitingForSearch?rows.map(user=><button type="button" key={user.userId} disabled={busy} className={selectedUser===user.userId?'selected':''} aria-pressed={selectedUser===user.userId} onClick={()=>{setSelectedUser(user.userId);setReview(null);setMutationError('');}}><span><strong>{identity(user)}</strong><small>{user.email||user.userId}</small><small>{user.roles.map(role=>role.roleName).join(' · ')||'No Operations role'}</small></span><span className="staff-person-status">{user.status}</span></button>):null}
   {waitingForSearch?<p role="status" className="staff-empty">Searching BazID…</p>:null}
   {listResource.data&&!listResource.loading&&!listResource.error&&!waitingForSearch&&!rows.length?<p className="staff-empty">{view==='employees'?query?'No employees match this search.':'No Operations roles have been assigned. Use Add staff to onboard an existing BazID account.':'No BazID users match this search.'}</p>:null}</div>
  </section><section className="staff-panel"><div className="staff-panel-heading"><h2>{selected?identity(selected):'Employee access'}</h2><p>{selected?.email||'Select an employee to inspect roles and permissions.'}</p></div>
   {selected?<><div className="staff-user-meta"><span>Status <strong>{selected.status}</strong></span>{selected.verificationLevel?<span>Verification <strong>{selected.verificationLevel}</strong></span>:null}</div><h3>Assigned roles</h3><div className="staff-assigned-roles">{selected.roles.map(role=><article key={role.assignmentId}><div><strong>{role.roleName}</strong><small>{role.roleKey}</small></div><button type="button" disabled={!canEdit} onClick={()=>prepare(role.roleKey,true)}>Revoke</button></article>)}{!selected.roles.length?<p className="staff-empty">No Operations access assigned.</p>:null}</div>
   <label className="staff-role-select">Role preset<select aria-label="Role preset" value={selectedRole} disabled={!canEdit||!roles.length} onChange={event=>{setSelectedRole(event.target.value);setReview(null);}}>{roles.map(role=><option key={role.key} value={role.key}>{role.name}</option>)}</select></label>
   {chosenRole?<div className="staff-role-preview"><p>{chosenRole.description}</p><details><summary>View {chosenRole.permissions.length} {chosenRole.permissions.length===1?'permission':'permissions'}</summary><div className="staff-permissions">{chosenRole.permissions.map(permission=><code key={permission}>{permission}</code>)}</div></details></div>:null}
   <p className="staff-scope-note">These are platform-wide Operations role presets. This screen does not apply extra region, branch or app restrictions to a grant.</p>
   {selected.status!=='ACTIVE'?<p className="staff-scope-note">Only active BazID accounts can receive a role. Existing roles can still be revoked.</p>:null}
   <button className="staff-primary" type="button" disabled={!canEdit||!chosenRole||selected.status!=='ACTIVE'||hasRole} onClick={()=>prepare(selectedRole)}>{hasRole?'Role already assigned':'Review role grant'}</button>
   </>:<p className="staff-empty">Choose a person from Employees or use Add staff to find their BazID account.</p>}
   {review?<section className="staff-review" aria-label="Review access change"><h3>{review.remove?'Revoke':'Grant'} {review.roleName}?</h3><p>Employee: <strong>{review.userName}</strong></p><p>{review.remove?'Remove this role’s permissions from the employee. Other assigned roles may still grant access.':'Grant the permissions shown for this role across Operations.'}</p><div><button className="staff-primary" type="button" disabled={busy||!canEdit} onClick={()=>void confirmChange()}>{busy?'Saving…':'Confirm access change'}</button><button type="button" disabled={busy} onClick={()=>setReview(null)}>Cancel</button></div></section>:null}
  </section></div>
  <section className="staff-panel staff-role-catalogue"><div className="staff-panel-heading"><h2>Role permissions</h2><p>Only a server-authorized staff manager can change access. Admin and Operations use the same platform role assignments.</p></div>{access.data&&!roles.length?<p className="staff-empty">No Operations role presets were returned. An administrator must provision the role catalogue.</p>:null}{roles.map(role=><details key={role.key}><summary>{role.name}<span>{role.permissions.length} {role.permissions.length===1?'permission':'permissions'}</span></summary><p>{role.description}</p><div className="staff-permissions">{role.permissions.map(permission=><code key={permission}>{permission}</code>)}</div></details>)}</section>
 </main></OpsShell>;
}
