import PublishedContent from '../../components/PublishedContent';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowUpRight, BadgeCheck, Contact, Fingerprint, LifeBuoy, LockKeyhole, MapPin, Navigation2, ShieldCheck } from 'lucide-react';
import { CTA, Eyebrow, PageHeading } from '../../components/Shared';
export const metadata: Metadata = { title: 'Safety at Drive', description: 'Learn about pickup and drop-off PINs, location-aware checks, driver verification and trip safety.' };
const pillars = [
  { icon: LockKeyhole, title: 'Start PIN', text: 'An independent pickup PIN is required before the system should allow a journey to begin. Never share it before you meet and verify the correct driver.' },
  { icon: Fingerprint, title: 'Finish PIN', text: 'A different end-of-trip PIN is used for the drop-off verification step. Keep both codes private until the correct moment.' },
  { icon: Navigation2, title: 'Location checks', text: 'The plan includes a 20-metre destination proximity condition with accuracy and safe-stop exception handling — never a guarantee of perfect GPS.' },
  { icon: BadgeCheck, title: 'Driver and vehicle review', text: 'The onboarding workflow calls for licence, vehicle and identity evidence and authorized review before driver approval.' },
  { icon: Contact, title: 'Private contact and sharing', text: 'Masked contact and trip sharing are product features. A shared reference alone should not be assumed to contain live GPS data.' },
  { icon: LifeBuoy, title: 'Report concerns', text: 'Use the in-app incident reporting and support process when available. For an immediate emergency, call local emergency services.' },
];
export default function Safety() {return <>
  <PageHeading eyebrow="SAFETY AT DRIVE" title="Your journey deserves a safer start." description="Practical verification, transparent information and responsible handling of trip concerns are central to the Drive design." dark />
  <section className="section"><div className="container"><div className="section-top"><div><Eyebrow>OUR SAFETY DESIGN</Eyebrow><h2>Considered at<br/><em>every checkpoint.</em></h2></div><p>Technology is one layer of safety, not a guarantee. These controls describe the latest planned and implemented workstreams; availability can vary by application build and rollout.</p></div><div className="benefit-grid safety-grid">{pillars.map(({icon:Icon,title,text})=><article className="benefit-card" key={title}><div className="benefit-icon"><Icon size={26}/></div><h3>{title}</h3><p>{text}</p></article>)}</div></div></section>
  <section className="section surface-section"><div className="container half-grid"><div><Eyebrow>BEFORE YOU ENTER</Eyebrow><h2>Check the details.<br/><em>Trust the process.</em></h2><p className="large-muted">Match the number plate, vehicle and driver in the app before boarding. Do not bypass trip verification even if someone says it is unnecessary.</p></div><div className="safety-checks"><div><BadgeCheck/><p>Confirm the driver and car against the booking details.</p></div><div><ShieldCheck/><p>Only enter the pickup PIN when ready to begin with the correct driver.</p></div><div><MapPin/><p>Confirm the correct destination and use the separate end PIN at completion.</p></div><div><LifeBuoy/><p>Report concerns through your app or contact local emergency services if there is immediate danger.</p></div></div></div></section>
  <section className="container section"><div className="note-panel"><ShieldCheck size={29}/><div><h3>Road safety matters</h3><p>Wear a seat belt throughout the journey. The planned trip-start announcements include a seat-belt reminder, but audio announcements must never replace a driver's and rider's responsibility to travel safely.</p></div><Link href="/help" className="text-link">Visit help centre <ArrowUpRight size={17}/></Link></div></section>
  <CTA title="Safer journeys begin with verified details." subtitle="Learn about community expectations, policies and the available support channels." />
<PublishedContent sections={["safety"]} /></>;}
