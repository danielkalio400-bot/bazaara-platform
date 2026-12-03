import {PlannedService} from '../components/PlannedService';
export default function Page(){return <PlannedService name="Bazaara One" path="/one" description="Membership, billing and benefit-access support." sections={[
{title:'Memberships',body:'Review membership status and the applicable paid access period.',owner:'Membership operations'},
{title:'Renewals',body:'Investigate failed renewals and billing enquiries.',owner:'Membership billing'},
{title:'Benefits & entitlements',body:'Investigate access against the approved plan. No benefit catalogue is configured here.',owner:'Membership operations'},
{title:'Cancellations',body:'Track cancellation requests and the applicable end of access.',owner:'Membership support'},
{title:'Billing cases',body:'Trace invoices and refer financial adjustments for authorised review.',owner:'Finance'},
{title:'Support',body:'Assign membership enquiries and record resolutions.',owner:'Customer support'}]}/>}
