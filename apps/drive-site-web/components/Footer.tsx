import Link from 'next/link';
import { ArrowUpRight, MoveUpRight, ShieldCheck } from 'lucide-react';
import { BrandMark } from './Logo';

const groups = [
  { title: 'Ride', items: [['How it works', '/riders'], ['Ride categories', '/riders'], ['Download rider app', '/download']] },
  { title: 'Earn', items: [['Become a driver', '/drivers'], ['Driver requirements', '/drivers'], ['Driver app', '/download']] },
  { title: 'Company', items: [['About Bazaara Drive', '/about'], ['Progress & milestones', '/achievements'], ['Safety', '/safety'], ['Celebrations & offers', '/celebrations']] },
  { title: 'Help & legal', items: [['Help centre', '/help'], ['Legal centre', '/legal'], ['Privacy notice', '/legal/privacy'], ['Terms of use', '/legal/terms'], ['Cancellations & refunds', '/legal/cancellations-refunds']] },
];

export default function Footer() {
  return (
    <footer className="footer bw-footer">
      <div className="container footer-top bw-footer-grid">
        <div className="footer-intro">
          <BrandMark inverse />
          <p>Drive by Bazaara. Designed to make every journey simpler, clearer and more connected.</p>
          <Link className="footer-link" href="/download">Explore Drive <MoveUpRight size={16}/></Link>
        </div>
        {groups.map(group => (
          <div className="footer-group" key={group.title}>
            <h3>{group.title}</h3>
            {group.items.map(([name, href]) => <Link key={`${name}-${href}`} href={href}>{name}</Link>)}
          </div>
        ))}
      </div>
      <div className="container footer-bottom bw-footer-bottom">
        <p>© {new Date().getFullYear()} Bazaara Drive. Information website preview — subject to launch approval.</p>
        <span><ShieldCheck size={15}/> Designed for informed journeys <ArrowUpRight size={14}/></span>
      </div>
    </footer>
  );
}
