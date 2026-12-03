import PublishedContent from '../../components/PublishedContent';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowUpRight, BadgeCheck, CarFront, CheckCircle2, CircleDollarSign, LockKeyhole, MapPin, MapPinned, Route, ShieldCheck, Wallet } from 'lucide-react';
import { CTA, Eyebrow, PageHeading } from '../../components/Shared';
import { links } from '../../lib/site';

export const metadata: Metadata = { title: 'Ride with Drive', description: 'Bazaara Drive rider experience: ride types, secure PIN verification and Wallet-connected payments.' };
const steps = [
  { n: '01', icon: MapPinned, title: 'Choose your route', description: 'Set the pickup and destination first. Check that the location markers match where you actually want to be collected and dropped.' },
  { n: '02', icon: CarFront, title: 'Compare ride options', description: 'Review eligible categories, driver information and the estimated accepted fare before confirming your request.' },
  { n: '03', icon: LockKeyhole, title: 'Verify the pickup', description: 'Check the vehicle and driver, then use your pickup PIN at the correct point to authorize trip start.' },
  { n: '04', icon: ShieldCheck, title: 'Finish securely', description: 'A separate drop-off PIN and location-aware completion checks help verify that the trip ends where expected.' },
];
export default function Riders() {
  return <>
    <PageHeading eyebrow="FOR RIDERS" title="Your destination. Your way." description="Choose your pickup and destination, then review your ride and pay with Bazaara Wallet.">
      <Link href={links.riderWeb || '/download'} className="btn btn-dark">
        {links.riderWeb ? 'Sign in on Rider Web' : 'Find the rider app'} <ArrowUpRight size={18} />
      </Link>
    </PageHeading>
    <section className="section"><div className="container"><div className="section-top"><div><Eyebrow>FROM START TO FINISH</Eyebrow><h2>One journey.<br/><em>Four clear steps.</em></h2></div><p>Built around an intuitive map and straightforward confirmation rather than unnecessary screens.</p></div><div className="step-grid">{steps.map(({n,icon:Icon,title,description})=><article className="step-card" key={n}><div className="step-number">{n}</div><Icon size={31} strokeWidth={1.5}/><h3>{title}</h3><p>{description}</p></article>)}</div></div></section>
    <section className="section surface-section"><div className="container half-grid"><div><Eyebrow>RIDE CATEGORIES</Eyebrow><h2>Room for<br/><em>your plans.</em></h2><p className="large-muted">Vehicle categories are subject to availability, driver verification and regional tariffs. Travellers is not yet approved for booking.</p><Link href="/download" className="btn btn-dark">Official rider downloads <ArrowUpRight size={18}/></Link></div><div className="option-list"><div><CarFront/><span><strong>Bazaara</strong><small>Everyday rides · up to four passengers</small></span><CheckCircle2 size={18}/></div><div><CarFront/><span><strong>Comfort</strong><small>Eligible higher-comfort vehicles · up to four</small></span><CheckCircle2 size={18}/></div><div><CarFront/><span><strong>XL</strong><small>Group travel · up to six passengers</small></span><CheckCircle2 size={18}/></div><div><BadgeCheck/><span><strong>Premium</strong><small>Eligible premium vehicles · up to four</small></span><CheckCircle2 size={18}/></div><div><Route/><span><strong>Travellers — planned</strong><small>Up to eight passengers · tariff pending approval</small></span><CheckCircle2 size={18}/></div></div></div></section>
    <section className="section"><div className="container"><Eyebrow>PAYMENT & PROTECTION</Eyebrow><h2 className="section-heading">Fare clarity, built in.</h2><div className="drive-fact-strip"><article><Wallet size={25}/><strong>Wallet only</strong><small>Bazaara Drive is designed for Bazaara Wallet payments rather than cash fares.</small></article><article><CircleDollarSign size={25}/><strong>50% + 50%</strong><small>The accepted base fare is planned to be secured with half debited and half reserved in Wallet at booking.</small></article><article><MapPin size={25}/><strong>Arrival & waiting</strong><small>The planning schedule allows five free minutes after verified driver arrival, then ₦100 per billable minute, subject to a ₦1,500 cap.</small></article></div><div className="drive-rule-note">The figures above reflect the current product-planning baseline, not binding published customer terms. Final fares, timing and cancellation charges must match the live app and legally approved policy before launch. For immediate personal safety concerns, use local emergency services.</div></div></section>
    <CTA title="Ready for your next journey?" subtitle="Find your official rider app channel when public downloads become available." dark />
  <PublishedContent sections={["riders"]} /></>;
}
