import Link from 'next/link';
import { ArrowRight, ArrowUpRight, BadgeCheck, CarFront, Check, ChevronRight, CircleDollarSign, Clock3, Fingerprint, MapPin, MoveUpRight, Navigation, ShieldCheck, Smartphone, Sparkles, Wallet } from 'lucide-react';
import JourneyArt from '../components/JourneyArt';
import { CTA, Eyebrow, TextLink } from '../components/Shared';

const benefits = [
  { icon: MapPin, n: '01', title: 'A simpler way to ride', text: 'Choose a pickup, add your destination and find the ride option that suits your journey.' },
  { icon: Wallet, n: '02', title: 'Pay with confidence', text: 'A wallet-connected experience designed to keep ride payments in one familiar place.' },
  { icon: ShieldCheck, n: '03', title: 'Safety is built in', text: 'Trip verification, safety information and support designed around the whole journey.' },
];

export default function Home() {
  return <>
    <section className="home-hero">
      <div className="container hero-shell">
        <div className="hero-copy">
          <Eyebrow>INTRODUCING BAZAARA DRIVE</Eyebrow>
          <h1>Go further.<br/><span>Feel closer.</span></h1>
          <p>A more thoughtful way to move. Discover rides shaped around your day, with simple booking, considered safety and a seamless experience from pickup to drop-off.</p>
          <div className="hero-actions"><Link href="/riders" className="btn btn-dark btn-lg">Explore rides <ArrowUpRight size={19}/></Link><Link href="/drivers" className="btn btn-outline btn-lg">Drive with us <ArrowRight size={18}/></Link></div>
          <div className="hero-trust"><span className="hero-trust-icon"><ShieldCheck size={20}/></span><span><strong>Made to move with you</strong><small>Built around riders and drivers</small></span></div>
        </div>
        <JourneyArt />
      </div>
      <div className="container hero-marquee"><span>THE JOURNEY IS JUST BEGINNING</span><div/><span>DRIVE BY BAZAARA</span><div/><span>YOUR CITY. YOUR WAY.</span></div>
    </section>

    <section className="section section-benefits" id="why-drive"><div className="container">
      <div className="section-top"><div><Eyebrow>EVERY DETAIL MATTERS</Eyebrow><h2>Movement made<br/><em>meaningful.</em></h2></div><p>From a quick trip across town to the journey that matters most, Drive is being designed to make getting there feel effortless.</p></div>
      <div className="benefit-grid">{benefits.map(({ icon: Icon, n, title, text }) => <article key={n} className="benefit-card"><div className="benefit-top"><div className="benefit-icon"><Icon size={26} strokeWidth={1.6}/></div><span>{n} / 03</span></div><h3>{title}</h3><p>{text}</p><div className="benefit-rule"/></article>)}</div>
    </div></section>

    <section className="section dark-feature"><div className="container dark-feature-grid"><div className="dark-feature-copy"><Eyebrow light>RIDE YOUR WAY</Eyebrow><h2>The right ride.<br/>For <i>every</i> moment.</h2><p>Whether you're heading out on your own or making room for everyone, explore a Drive experience with options designed around different trips.</p><TextLink href="/riders">See how riding works</TextLink><div className="dark-micro"><Check size={17}/> Ride selection designed around your plans</div></div><div className="ride-selector"><div className="selector-head"><span>CHOOSE YOUR RIDE</span><span className="selector-head-icon"><Navigation size={18}/></span></div><div className="selector-title">Where will today take you?</div><div className="selector-option"><div className="ride-icon-box"><CarFront size={27}/></div><div><strong>Bazaara</strong><small>Everyday city rides</small></div><span className="selected-circle"><Check size={13}/></span></div><div className="selector-option"><div className="ride-icon-box mint"><Sparkles size={25}/></div><div><strong>Comfort</strong><small>A little more room to relax</small></div><ChevronRight size={19} color="#738380"/></div><div className="selector-option"><div className="ride-icon-box"><CarFront size={29}/></div><div><strong>XL</strong><small>Extra space for the journey</small></div><ChevronRight size={19} color="#738380"/></div><div className="selector-foot"><ShieldCheck size={16}/> Ride availability varies by area</div></div></div></section>

    <section className="section split-section"><div className="container split-grid"><div className="safety-art"><div className="safety-art-ambient"/><div className="safety-art-shield"><ShieldCheck size={94} strokeWidth={1.15}/></div><div className="safety-art-label">CONFIDENCE<br/>AT EVERY TURN <span>↗</span></div><div className="safety-mini-card"><Fingerprint size={23}/><span><strong>Trip verification</strong><small>Built into the journey</small></span><BadgeCheck size={20} className="mini-check"/></div></div><div className="split-copy"><Eyebrow>MORE THAN GETTING THERE</Eyebrow><h2>Safety isn't an extra.<br/><em>It's essential.</em></h2><p>We believe confidence should be part of every journey. Drive is designed with practical safeguards that help riders and drivers know what to expect.</p><ul className="check-list"><li><ShieldCheck size={19}/> Trip verification checkpoints</li><li><BadgeCheck size={19}/> Clear driver and vehicle details</li><li><Smartphone size={19}/> In-app support and trip information</li></ul><TextLink href="/safety">Explore our approach to safety</TextLink></div></div></section>

    <section className="section driver-banner"><div className="container driver-banner-inner"><div className="driver-banner-text"><Eyebrow light>FOR THE PEOPLE BEHIND THE WHEEL</Eyebrow><h2>More than a drive.<br/><em>It's your next chapter.</em></h2><p>Explore the tools, journey and requirements for drivers interested in joining the Bazaara Drive network.</p><Link href="/drivers" className="btn btn-light btn-lg">Explore driving <ArrowUpRight size={19}/></Link></div><div className="driver-art" aria-hidden="true"><div className="driver-ring ring-one"/><div className="driver-ring ring-two"/><div className="driver-ring ring-three"/><div className="driver-wheel"><div className="wheel-core"/></div><div className="driver-art-word">DRIVE</div></div></div></section>

    <section className="section download-teaser"><div className="container"><div className="teaser-grid"><div><Eyebrow>READY WHEN YOU ARE</Eyebrow><h2>Everything moves<br/>with <em>you.</em></h2><p>One destination for the Bazaara Drive rider and driver experiences. Find official app destinations and access the web experience when available.</p><Link className="btn btn-dark" href="/download">Explore downloads <MoveUpRight size={18}/></Link></div><div className="app-showcase"><div className="app-showcase-glow"/><div className="app-phone"><div className="phone-notch"/><div className="phone-ui"><span>drive <b>✦</b></span><h3>Where to?</h3><div className="phone-bar"/><div className="phone-bar short"/><div className="phone-map"><MapPin size={26}/></div><div className="phone-bottom">YOUR NEXT JOURNEY <ArrowUpRight size={17}/></div></div></div><span className="app-showcase-label">MADE FOR THE MOVE</span></div></div></div></section>

    <section className="section final-navigation"><div className="container"><div className="section-top"><div><Eyebrow>GET TO KNOW DRIVE</Eyebrow><h2>Everything you<br/><em>need to know.</em></h2></div></div><div className="link-list"><Link href="/about"><span><span className="link-list-number">01</span><strong>About Bazaara Drive</strong></span><ArrowUpRight/></Link><Link href="/achievements"><span><span className="link-list-number">02</span><strong>Progress & milestones</strong></span><ArrowUpRight/></Link><Link href="/legal"><span><span className="link-list-number">03</span><strong>Legal & policies</strong></span><ArrowUpRight/></Link><Link href="/help"><span><span className="link-list-number">04</span><strong>Help & support</strong></span><ArrowUpRight/></Link></div></div></section>
    <CTA title="Some journeys change everything." subtitle="Discover the Drive experience built for wherever you're going next." dark/>
  </>;
}
