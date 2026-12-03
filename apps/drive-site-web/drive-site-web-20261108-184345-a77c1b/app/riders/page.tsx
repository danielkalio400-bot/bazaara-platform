import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowUpRight, CarFront, CheckCircle2, MapPinned, ShieldCheck, Wallet, Route } from 'lucide-react';
import { CTA, Eyebrow, PageHeading } from '../../components/Shared';
export const metadata: Metadata = { title: 'Ride with Drive', description: 'How riding with Bazaara Drive is designed to work.' };
const steps = [
  { n: '01', icon: MapPinned, title: 'Set your route', description: 'Choose your pickup location and destination in the rider experience.' },
  { n: '02', icon: CarFront, title: 'Choose a ride', description: 'Review available vehicle categories and the fare shown for your journey.' },
  { n: '03', icon: ShieldCheck, title: 'Verify your pickup', description: 'Check driver and vehicle details, and follow the app’s trip verification instructions.' },
  { n: '04', icon: Wallet, title: 'Arrive & pay', description: 'Complete the journey using the integrated Drive and Bazaara Wallet experience.' },
];
export default function Riders() {
  return <><PageHeading eyebrow="RIDE WITH DRIVE" title="A little less hassle. A lot more going places." description="Designed for everyday journeys, special plans and everything between. Get to know the rider experience."/><section className="section"><div className="container"><div className="section-top"><div><Eyebrow>THE JOURNEY</Eyebrow><h2>Four simple steps.<br/><em>One smooth move.</em></h2></div></div><div className="step-grid">{steps.map(({ n, icon: Icon, title, description }) => <article className="step-card" key={n}><div className="step-number">{n}</div><Icon size={30} strokeWidth={1.5}/><h3>{title}</h3><p>{description}</p></article>)}</div></div></section><section className="section surface-section"><div className="container half-grid"><div><Eyebrow>RIGHT FOR YOUR DAY</Eyebrow><h2>Options designed<br/>around <em>you.</em></h2><p className="large-muted">Explore ride categories as they become available in your city. Your app shows current availability and pricing.</p><Link href="/download" className="btn btn-dark">Find your app <ArrowUpRight size={18}/></Link></div><div className="option-list"><div><CarFront/><span><strong>Bazaara</strong><small>Everyday city rides</small></span><CheckCircle2 size={18}/></div><div><Route/><span><strong>Comfort</strong><small>For a little extra ease</small></span><CheckCircle2 size={18}/></div><div><CarFront/><span><strong>XL</strong><small>More room when you need it</small></span><CheckCircle2 size={18}/></div></div></div></section><CTA title="The city is yours to explore." subtitle="Get access to the official rider app and the online booking experience when released."/></>;
}
