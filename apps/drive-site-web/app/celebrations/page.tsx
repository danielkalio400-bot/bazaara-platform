import Link from 'next/link';
import {websiteMarket} from '../../components/PublishedContent';
import {publicCampaigns,campaignDate} from '../../lib/campaigns';
export const metadata={title:'Celebrations and offers'};
export default async function Celebrations({searchParams}:{searchParams:Promise<{market?:string|string[]}>}){
 const market=websiteMarket((await searchParams).market),result=await publicCampaigns(market);
 return <section className="section"><div className="container"><h1>Celebrations and offers</h1><p>Published Bazaara Drive campaign information for {market==='GH'?'Ghana':'Nigeria'}.</p><nav aria-label="Campaign market"><Link className="text-link" href="/celebrations?market=NG">Nigeria</Link>{' · '}<Link className="text-link" href="/celebrations?market=GH">Ghana</Link></nav>{result.status!=='READY'?<div role="status"><p>Published updates are temporarily unavailable.</p><Link className="text-link" href={'/celebrations?market='+market}>Retry published updates</Link></div>:result.data.length===0?<p>No current approved campaigns are published for this market.</p>:result.data.map(row=><article className="section surface-section" key={row.id}><h2>{row.title}</h2><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{row.body}</p><p>Ends {campaignDate(row.endsAt,market)} ({market==='GH'?'Africa/Accra':'Africa/Lagos'})</p><Link className="text-link" href={'/celebrations/'+row.id+'?market='+market}>Read published terms</Link></article>)}</div></section>;
}
