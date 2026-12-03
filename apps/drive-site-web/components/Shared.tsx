import Link from 'next/link';
import { ArrowUpRight, MoveUpRight } from 'lucide-react';
import type { ReactNode } from 'react';

export function Eyebrow({ children, light = false }: { children: ReactNode; light?: boolean }) {
  return <span className={`eyebrow ${light ? 'eyebrow-light' : ''}`}><span className="eyebrow-dot"/>{children}</span>;
}

export function PageHeading({ eyebrow, title, description, dark = false, children }: { eyebrow: string; title: string; description: string; dark?: boolean; children?: ReactNode }) {
  return <section className={`page-heading ${dark ? 'page-heading-dark' : ''}`}><div className="container"><Eyebrow light={dark}>{eyebrow}</Eyebrow><h1>{title}</h1><p>{description}</p>{children}</div></section>;
}

export function CTA({ title = 'Your next move starts here.', subtitle = 'Find the right Drive experience for you.', dark = false }: { title?: string; subtitle?: string; dark?: boolean }) {
  return <section className="container cta-wrap"><div className={`cta-panel ${dark ? 'cta-panel-dark' : ''}`}><div><Eyebrow light={dark}>Go with Drive</Eyebrow><h2>{title}</h2><p>{subtitle}</p></div><Link href="/download" className={`btn ${dark ? 'btn-light' : 'btn-dark'}`}>Explore downloads <MoveUpRight size={18}/></Link><div className="cta-lines" aria-hidden="true"/></div></section>;
}

export function TextLink({ href, children }: { href: string; children: ReactNode }) {
  return <Link className="text-link" href={href}>{children}<ArrowUpRight size={18}/></Link>;
}
