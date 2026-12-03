'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, X, ArrowUpRight, ChevronDown } from 'lucide-react';
import { useState, useEffect } from 'react';
import { BrandMark } from './Logo';

const items = [
  { href: '/riders', label: 'Ride' },
  { href: '/drivers', label: 'Drive & earn' },
  { href: '/safety', label: 'Safety' },
  { href: '/about', label: 'About' },
  { href: '/help', label: 'Help' },
];

export default function Navigation() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [companyOpen, setCompanyOpen] = useState(false);
  useEffect(() => { setOpen(false); setCompanyOpen(false); }, [pathname]);

  return (
    <header className="site-header">
      <div className="nav-shell container">
        <BrandMark />
        <nav className="desktop-links" aria-label="Main navigation">
          {items.map(item => <Link key={item.href} href={item.href} className={pathname === item.href ? 'nav-link active' : 'nav-link'}>{item.label}</Link>)}
          <div className="nav-dropdown">
            <button className="nav-link nav-trigger" type="button" onClick={() => setCompanyOpen(!companyOpen)} aria-expanded={companyOpen}>Explore <ChevronDown size={14} /></button>
            {companyOpen && <div className="nav-dropdown-menu"><Link href="/achievements">Progress & milestones</Link><Link href="/legal">Legal & policies</Link></div>}
          </div>
        </nav>
        <div className="nav-actions"><Link href="/download" className="btn btn-dark nav-cta">Get the app <ArrowUpRight size={17} /></Link><button className="mobile-toggle" aria-label={open ? 'Close navigation' : 'Open navigation'} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? <X size={23}/> : <Menu size={23}/>}</button></div>
      </div>
      {open && <nav className="mobile-nav" aria-label="Mobile navigation"><div className="container mobile-links">{items.map(item => <Link key={item.href} href={item.href}>{item.label}<ArrowUpRight size={17}/></Link>)}<Link href="/achievements">Progress & milestones<ArrowUpRight size={17}/></Link><Link href="/legal">Legal & policies<ArrowUpRight size={17}/></Link><Link href="/download" className="mobile-download">Get the app <ArrowUpRight size={18}/></Link></div></nav>}
    </header>
  );
}
