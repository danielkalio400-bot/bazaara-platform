import Link from 'next/link';
import {notFound} from 'next/navigation';
import {websiteMarket} from '../../../components/PublishedContent';
import {publicCampaign,campaignDate} from '../../../lib/campaigns';
export const metadata={title:'Published celebration terms'};
export default async function CampaignTerms({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{market?:string|string[]}>}){
 const {id}=await params,market=websiteMarket((await searchParams).market),result=await publicCampaign(id,market);if(result.status==='MISSING')notFound();
 if(result.status!=='READY')return <section className="section"><div className="container"><h1>Published campaign terms</h1><p role="status">The published terms are temporarily unavailable. No booking or payment has been made.</p><Link className="text-link" href={'/celebrations/'+encodeURIComponent(id)+'?market='+market}>Retry published terms</Link></div></section>;
 const campaign=result.data,now=Date.now(),active=campaign.state==='APPROVED'&&Date.parse(campaign.startsAt)<=now&&Date.parse(campaign.endsAt)>now;
 return <section className="section"><article className="container"><h1>{campaign.title}</h1><p>{market==='GH'?'Ghana':'Nigeria'} · {active?'Currently published':'Closed for new participation'}</p><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{campaign.body}</p><p>From {campaignDate(campaign.startsAt,market)} to {campaignDate(campaign.endsAt,market)} ({market==='GH'?'Africa/Accra':'Africa/Lagos'})</p><h2>Published terms</h2><div className="prose-side" style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{campaign.terms}</div><p>Reading this page does not book a ride, authorize payment or claim a prize. Eligibility and availability must be confirmed through the applicable app programme.</p><Link className="text-link" href={'/celebrations?market='+market}>All current celebrations and offers</Link></article></section>;
}
