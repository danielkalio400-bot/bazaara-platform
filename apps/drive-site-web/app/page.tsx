import PublishedContent from '../components/PublishedContent';
import PublishedSeasonal from '../components/PublishedSeasonal';
import Link from 'next/link';
import { links } from '../lib/site';
import {
  ArrowRight, ArrowUpRight, BadgeCheck, CarFront, Check, Clock3,
  CreditCard, Fingerprint, MapPin, Navigation2, ShieldCheck, Smartphone, Sparkles,
  UsersRound, Wallet, Route, Car, LockKeyhole, BookOpen, Headphones,
} from 'lucide-react';

const services = [
  { name: 'Bazaara', eyebrow: 'Everyday rides', description: 'Your go-to for everyday journeys.', href: '/riders', cls: 'blue', glyph: CarFront, meta: 'Up to 4 passengers' },
  { name: 'Comfort', eyebrow: 'More comfort', description: 'A considered upgrade to your trip.', href: '/riders', cls: 'mint', glyph: Car, meta: 'Up to 4 passengers' },
  { name: 'XL', eyebrow: 'Room together', description: 'Travel with a larger group.', href: '/riders', cls: 'lavender', glyph: UsersRound, meta: 'Up to 6 passengers' },
  { name: 'Premium', eyebrow: 'Elevated journeys', description: 'A more distinguished way to ride.', href: '/riders', cls: 'sand', glyph: Sparkles, meta: 'Up to 4 passengers' },
  { name: 'Travellers', eyebrow: 'Planned category', description: 'A future option for bigger groups.', href: '/riders', cls: 'ink', glyph: Route, meta: 'Tariff approval pending' },
];
const steps = [
  { icon: MapPin, num: '01', title: 'Set your destination', text: 'Choose pickup and drop-off locations before exploring your ride options.' },
  { icon: CarFront, num: '02', title: 'Find your ride', text: 'Review available ride classes, your fare and your driver information.' },
  { icon: Fingerprint, num: '03', title: 'Confirm your journey', text: 'The product design includes separate PIN checks at pickup and drop-off.' },
];
const progress = [
  { label: 'PRODUCT DEVELOPMENT', title: 'A stronger foundation for every ride', text: 'Rider booking, Wallet, trip verification and driver flows are part of the documented Drive roadmap.', href: '/achievements', id: '01' },
  { label: 'DRIVER EXPERIENCE', title: 'More thoughtful vehicle verification', text: 'The latest driver specification adds a structured vehicle catalogue and dedicated identity-review workflow.', href: '/drivers', id: '02' },
  { label: 'TRUST & TRANSPARENCY', title: 'Building safety into the journey', text: 'Learn how PIN checks, driver review, arrival alerts and support are intended to work together.', href: '/safety', id: '03' },
];

export default function Home() {
  return (
    <>
      <section className="bw-hero" aria-labelledby="bw-title">
        <div className="container bw-hero-inner">
          <div className="bw-hero-copy">
            <PublishedSeasonal />
            <div className="bw-eyebrow"><span className="bw-pulse" /> MOVING WITH PURPOSE</div>
            <h1 id="bw-title">Your city.<br /><span>More possibilities.</span></h1>
            <p>Request a ride with Bazaara Drive, or open the driver app to manage your vehicle, trips and earnings.</p>
            <div className="bw-actions">
              <Link href={links.riderWeb || '/riders'} className="bw-btn bw-btn-primary">
                {links.riderWeb ? 'Open Rider Web' : 'For riders'} <ArrowUpRight size={19} />
              </Link>
              <Link href={links.driverWeb || '/drivers'} className="bw-btn bw-btn-ghost">
                {links.driverWeb ? 'Open Driver Web' : 'For drivers'} <ArrowRight size={19} />
              </Link>
            </div>
            <div className="bw-hero-footnote"><ShieldCheck size={17} /> A product preview — public release is not yet announced.</div>
          </div>
          <div className="bw-hero-picture" role="img" aria-label="Illustrated Bazaara Drive car travelling across a city">
            <img src="/drive-city-illustration.svg" alt="" />
            <div className="bw-picture-marker bw-picture-marker-top"><span /> MOVE YOUR WAY</div>
            <div className="bw-picture-floating">
              <div className="bw-floating-top"><CarFront size={19} /> BAZAARA DRIVE <BadgeCheck size={18} /></div>
              <strong>Where are we going?</strong>
              <span><MapPin size={17} /> Your next destination</span>
              <div className="bw-float-bottom"><span>Rides, made clearer.</span><ArrowUpRight size={18}/></div>
            </div>
            <div className="bw-picture-marker bw-picture-marker-bottom">YOUR JOURNEY STARTS HERE <span>01 / DRIVE</span></div>
          </div>
        </div>
      </section>

      <section className="bw-services bw-section" id="rides">
        <div className="container">
          <div className="bw-section-head">
            <div><span className="bw-kicker">OUR RIDE OPTIONS</span><h2>Find a ride that <em>fits.</em></h2></div>
            <p>For the everyday commute, a little extra comfort or more people along for the ride. Actual availability depends on launch readiness and vehicle eligibility.</p>
          </div>
          <div className="bw-service-grid">
            {services.map((item) => {
              const Icon = item.glyph;
              return <Link key={item.name} href={item.href} className={`bw-service-card bw-service-${item.cls}`}>
                <div className="bw-service-top"><span>{item.eyebrow}</span><ArrowUpRight size={20}/></div>
                <div className="bw-service-illustration" aria-hidden="true"><div className="bw-service-orbit"/><Icon size={84} strokeWidth={1.05}/></div>
                <div className="bw-service-copy"><h3>{item.name}</h3><p>{item.description}</p><small>{item.meta}</small></div>
              </Link>;
            })}
          </div>
          <div className="bw-services-bottom"><span><BadgeCheck size={18}/> Five categories in the current driver specification</span><Link href="/riders">Explore the ride experience <ArrowRight size={19}/></Link></div>
        </div>
      </section>

      <section className="bw-feature bw-section">
        <div className="container bw-feature-inner">
          <div className="bw-feature-graphic">
            <div className="bw-feature-satellite bw-satellite-one"><Navigation2 size={23} /> Location selected</div>
            <div className="bw-feature-device">
              <div className="bw-phone-notch"/>
              <div className="bw-phone-top"><strong>drive<span>.</span></strong><span>9:41 <span className="bw-small-bars">▂▄▆</span></span></div>
              <div className="bw-phone-map"><div className="bw-map-street street-a"/><div className="bw-map-street street-b"/><div className="bw-map-street street-c"/><div className="bw-map-road"/><span className="bw-map-car"><CarFront size={21}/></span><span className="bw-map-pin"><MapPin size={24} fill="currentColor"/></span></div>
              <div className="bw-phone-sheet"><div className="bw-sheet-handle"/><strong>Where to?</strong><div><span className="bw-dot-blue"/> Pickup location</div><div><span className="bw-dot-dark"/> Choose destination</div><div className="bw-phone-preview-btn">Explore ride options <ArrowRight size={17}/></div></div>
            </div>
            <div className="bw-feature-satellite bw-satellite-two"><Wallet size={21}/> Wallet-connected</div>
          </div>
          <div className="bw-feature-text"><span className="bw-kicker">THE RIDER APP</span><h2>A better trip starts with <em>where to.</em></h2><p>Find your pickup, choose your destination and review your options before requesting a ride. The Bazaara experience is designed to keep important trip details close at hand.</p>
            <div className="bw-inline-features"><span><Check size={18}/> Clear fare review</span><span><Check size={18}/> Pickup and destination first</span><span><Check size={18}/> Connected Bazaara Wallet</span></div>
            <Link href="/riders" className="bw-btn bw-btn-primary">Explore riding <ArrowUpRight size={19}/></Link>
          </div>
        </div>
      </section>

      <section className="bw-how bw-section">
        <div className="container"><div className="bw-section-head bw-head-tight"><div><span className="bw-kicker">HOW IT IS DESIGNED TO WORK</span><h2>From here to there, <em>simplified.</em></h2></div></div>
        <div className="bw-how-grid">{steps.map(({icon:Icon,num,title,text})=><article className="bw-step" key={num}><div className="bw-step-top"><span>{num}</span><Icon size={37} strokeWidth={1.45}/></div><h3>{title}</h3><p>{text}</p></article>)}</div></div>
      </section>

      <section className="bw-safety-section bw-section">
        <div className="container bw-safety-inner">
          <div className="bw-safety-copy"><span className="bw-kicker bw-light">SAFETY MATTERS</span><h2>Confidence is part of <em>the journey.</em></h2><p>Getting from one place to another should come with clear information and the right safeguards. Bazaara Drive is being designed with rider and driver verification, PIN-protected trip stages and support tools.</p><Link href="/safety" className="bw-btn bw-btn-white">Learn about safety <ArrowUpRight size={19}/></Link></div>
          <div className="bw-safety-visual"><div className="bw-safety-glow"/><div className="bw-safety-shield"><ShieldCheck size={115} strokeWidth={1.1}/></div><div className="bw-safety-chip bw-chip-one"><Fingerprint size={21}/> PIN verification</div><div className="bw-safety-chip bw-chip-two"><LockKeyhole size={21}/> Verified trip stages</div><div className="bw-safety-chip bw-chip-three"><Headphones size={21}/> Help when needed</div></div>
        </div>
      </section>

      <section className="bw-earn bw-section">
        <div className="container bw-earn-inner">
          <div className="bw-earn-art"><div className="bw-earn-label">BAZAARA / DRIVER</div><div className="bw-earn-loop"/><div className="bw-earn-car"><CarFront size={152} strokeWidth={1.1}/></div><div className="bw-earn-info"><span><Clock3 size={19}/> Flexible opportunities</span><span><CreditCard size={19}/> Earnings overview</span></div></div>
          <div className="bw-earn-copy"><span className="bw-kicker">DRIVE AND EARN</span><h2>Your next opportunity starts <em>behind the wheel.</em></h2><p>Explore a driver experience built around clear trip information, structured vehicle onboarding, and earnings tracking. Final approval requires review of driver and vehicle information.</p><Link href="/drivers" className="bw-btn bw-btn-primary">Explore driving <ArrowUpRight size={19}/></Link><small>Driver registration and service areas are subject to verification and launch readiness.</small></div>
        </div>
      </section>

      <section className="bw-downloads bw-section" id="downloads"><div className="container bw-download-inner">
        <div className="bw-download-copy"><span className="bw-kicker bw-light">GET THE APP</span><h2>Your next journey, <em>in your hands.</em></h2><p>Find the rider and driver apps in one place. Official store links will be enabled once release destinations are confirmed.</p><div className="bw-download-links"><Link href="/download" className="bw-btn bw-btn-white">Download options <ArrowUpRight size={19}/></Link><Link href="/help" className="bw-text-on-dark">Need help? <ArrowRight size={19}/></Link></div></div>
        <div className="bw-download-art" aria-hidden="true"><div className="bw-dl-halo"/><div className="bw-dl-device"><div className="bw-phone-notch"/><div className="bw-dl-app-icon"><img src="/bazaara-mark.png" alt=""/></div><strong>drive<span>.</span></strong><p>Move your way.</p><div className="bw-dl-path"><span/><span/><span/></div></div></div>
      </div></section>

      <section className="bw-updates bw-section"><div className="container">
        <div className="bw-section-head"><div><span className="bw-kicker">LATEST FROM DRIVE</span><h2>What's moving <em>forward.</em></h2></div><Link href="/achievements" className="bw-updates-all">View our progress <ArrowUpRight size={18}/></Link></div>
        <div className="bw-update-grid">{progress.map((item)=><Link href={item.href} className="bw-update-card" key={item.id}><div className="bw-update-art"><span>{item.id} / DRIVE</span>{item.id === '01' ? <Route size={72} strokeWidth={1.2}/> : item.id === '02' ? <CarFront size={72} strokeWidth={1.2}/> : <ShieldCheck size={72} strokeWidth={1.2}/>}</div><span className="bw-update-tag">{item.label}</span><h3>{item.title}</h3><p>{item.text}</p><span className="bw-update-link">Read more <ArrowUpRight size={17}/></span></Link>)}</div>
      </div></section>

      <section className="bw-end-cta"><div className="container bw-end-inner"><div><span className="bw-kicker">EXPLORE THE PLATFORM</span><h2>Ready for what moves you?</h2><p>Learn about Bazaara Drive, official apps, safety and support.</p></div><Link href="/about" className="bw-btn bw-btn-primary">About Bazaara Drive <ArrowUpRight size={19}/></Link></div></section>
      <div className="bw-notice" role="note"><div className="container"><BookOpen size={17}/> This is a pre-launch website preview. Features and prices are subject to final approval. No bookings or payments are processed here.</div></div>
    <PublishedContent sections={["home","availability","announcements","promotions"]} /></>
  );
}
