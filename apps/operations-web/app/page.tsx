'use client';

import Link from 'next/link';
import { useLink, useResource } from '../../../packages/management-console/src/client';
import { ConsoleIcon } from '../../../packages/management-console/src/ConsoleIcon';
import { useSyncReload } from '../../../packages/platform-sync/src/react';
import { readOverview } from '../lib/overview';
import { OpsShell } from './components/OpsShell';
import { serviceDesks } from './components/operations-navigation';

type Case = {id:string; reference:string; subject:string; priority:string; status:string};
const format = new Intl.NumberFormat('en-NG');
const checked = new Intl.DateTimeFormat('en-NG',{timeZone:'Africa/Lagos',hour:'numeric',minute:'2-digit'});

export default function OperationsOverview(){
  const platform=useResource<unknown>('platform');
  const queue=useResource<{cases:Case[]}>('cases?limit=5&status=ESCALATED');
  const signIn=useLink('bazid',3004,'/bazid/sign-in?from=operations');
  useSyncReload(()=>{platform.refresh();queue.refresh();},['support','commerce.orders','food.orders','drive.rides','logistics','wallet']);
  const data=readOverview(platform.data);
  const issues=platform.error || (platform.data&&!data?'Workload data could not be read.':'');
  const signals=[
    {label:'Open support cases',value:data?.workload.supportOpen,href:'/support',tone:'blue'},
    {label:'Open risk cases',value:data?.workload.riskOpen,href:'/risk',tone:'rose'},
    {label:'Pending wallet funding',value:data?.finance.payFundingPending,href:'/pay',tone:'teal'},
  ];

  return <OpsShell active="/"><main className="ops-reset-main ops-desk-overview">
    <header className="ops-desk-intro"><div>
      <h1>Operations overview</h1>
      <p>Manage orders, rides, deliveries and payment issues from one workspace.</p>
    </div><Link href="/work" className="ops-desk-action">Open work queue <ConsoleIcon name="arrow" size={16}/></Link></header>

    {issues&&<div className="ops-desk-message" role="status">
      <span>{issues}</span>{signIn&&/sign.in|authorized/i.test(issues)&&<a href={signIn}>Sign in with BazID</a>}
      <button type="button" onClick={()=>{platform.refresh();queue.refresh();}}>Retry</button>
    </div>}

    <div className="ops-desk-overview-grid">
      <div className="ops-desk-main-stack">
        <section aria-labelledby="workload-title">
          <div className="ops-desk-section-head"><h2 id="workload-title">Workload at a glance</h2>
            <small>{platform.loading?'Loading workload…':data?'Updated '+checked.format(new Date(data.generatedAt))+' WAT':''}</small>
          </div>
          <div className="ops-desk-signal-grid">{signals.map(signal=><Link key={signal.label} href={signal.href} className="ops-desk-signal" data-tone={signal.tone}>
            <span>{signal.label}</span><strong>{signal.value===undefined?'—':format.format(signal.value)}</strong>
          </Link>)}</div>
        </section>
        <section aria-labelledby="desks-title">
          <div className="ops-desk-section-head"><h2 id="desks-title">Service workspaces</h2><Link href="/apps">All applications <ConsoleIcon name="arrow" size={14}/></Link></div>
          <div className="ops-desk-service-grid">
            {serviceDesks.map(desk=><Link href={desk.href} key={desk.href} className="ops-desk-service" data-tone={desk.tone}>
              <span className="ops-desk-service-icon"><ConsoleIcon name={desk.icon} size={20}/></span>
              <h3>{desk.label}</h3><p>{desk.description}</p>
              <span className="ops-desk-service-foot">
                {desk.count&&data?format.format(data.workload[desk.count])+' open':'Open workspace'}
                <ConsoleIcon name="arrow" size={15}/>
              </span>
            </Link>)}
          </div>
        </section>
      </div>
      <aside className="ops-desk-aside" aria-label="Priority work and shortcuts">
        <section className="ops-desk-queue">
          <div className="ops-desk-section-head"><h2>Escalated cases</h2><span className="ops-desk-alert-icon"><ConsoleIcon name="identity" size={18}/></span></div>
          {queue.loading&&<p role="status">Loading escalations…</p>}
          {queue.error&&<p>Escalations unavailable. <button type="button" onClick={queue.refresh}>Retry</button></p>}
          {queue.data?.cases.length===0&&<p>No escalated cases in the queue.</p>}
          {queue.data?.cases.map(item=><Link className="ops-desk-case" key={item.id} href={'/support?caseId='+encodeURIComponent(item.id)}>
            <div><small>{item.reference}</small><strong>{item.subject}</strong></div><span data-priority={item.priority}>{item.priority.toLowerCase()}</span>
          </Link>)}
          <Link className="ops-desk-panel-link" href="/support?status=ESCALATED">View escalations <ConsoleIcon name="arrow" size={15}/></Link>
        </section>
        <Link href="/commerce/checkout-recovery" className="ops-desk-shortcut">
          <span className="ops-desk-service-icon"><ConsoleIcon name="payments" size={20}/></span>
          <div><h2>Checkout recovery</h2><p>Follow up on incomplete Shopping checkouts and failed payments.</p></div>
          <ConsoleIcon name="arrow" size={18}/>
        </Link>
      </aside>
    </div>
  </main></OpsShell>;
}
