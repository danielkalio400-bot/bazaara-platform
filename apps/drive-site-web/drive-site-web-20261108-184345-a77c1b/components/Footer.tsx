import Link from 'next/link';
import { ArrowUpRight, MoveUpRight } from 'lucide-react';
import { BrandMark } from './Logo';

const groups = [
  { title: 'Discover', items: [['Ride', '/riders'], ['Drive & earn', '/drivers'], ['Safety', '/safety'], ['Downloads', '/download']] },
  { title: 'Company', items: [['About Drive', '/about'], ['Progress & milestones', '/achievements'], ['Help centre', '/help']] },
  { title: 'Legal', items: [['Legal centre', '/legal'], ['Privacy notice', '/legal/privacy'], ['Terms of use', '/legal/terms'], ['Cancellations', '/legal/cancellations-refunds']] },
];

export default function Footer() {
  return (
    <footer className="footer">
      <div className="container footer-top">
        <div className="footer-intro"><BrandMark inverse/><p>Thoughtfully designed journeys, built around the people who move.</p><Link className="footer-link" href="/download">Explore Drive <MoveUpRight size={16}/></Link></div>
        {groups.map(group => <div className="footer-group" key={group.title}><h3>{group.title}</h3>{group.items.map(([name, href]) => <Link key={href} href={href}>{name}</Link>)}</div>)}
      </div>
      <div className="container footer-bottom"><p>© {new Date().getFullYear()} Bazaara Drive. Public website preview.</p><span>Designed for the next move <ArrowUpRight size={14}/></span></div>
    </footer>
  );
}
