import {PlannedService} from '../components/PlannedService';
export default function Page(){return <PlannedService name="Pharmacy" path="/pharmacy" description="Partner verification, fulfilment and product-safety case oversight." sections={[
{title:'Pharmacy verification',body:'Review partner documents, licence status and renewal cases.',owner:'Verification team'},
{title:'Prescription review',body:'Licensed pharmacists make clinical and dispensing decisions. General Operations staff cannot access prescription documents.',owner:'Licensed pharmacy professionals'},
{title:'Catalogue & stock',body:'Monitor availability, expiry alerts and reported product concerns.',owner:'Pharmacy operations'},
{title:'Orders & fulfilment',body:'Track fulfilment only after the required professional review is complete.',owner:'Pharmacy operations'},
{title:'Complaints & recalls',body:'Assign reported product issues and track recall follow-up.',owner:'Product safety team'},
{title:'Refund reviews',body:'Collect case evidence and refer refund decisions to authorised Admin.',owner:'Authorised Admin'}]}/>}
