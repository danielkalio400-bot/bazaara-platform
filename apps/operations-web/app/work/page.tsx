import {Suspense} from 'react';
import WorkQueue from '../components/WorkQueue';
import {OpsShell} from '../components/OpsShell';
export default function Page(){return <OpsShell active="/work"><Suspense fallback={<p>Loading case queue…</p>}><WorkQueue/></Suspense></OpsShell>;}
