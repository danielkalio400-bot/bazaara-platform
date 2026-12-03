import Link from 'next/link';
import type { ReactNode } from 'react';
import styles from './legal.module.css';

export default function LegalShell({ children, active = 'policies' }: { children: ReactNode; active?: 'policies' | 'data' }) {
  return <div className={styles.shell} data-legal-release="bazaara-policies-v14">
    <a className={styles.skip} href="#legal-content">Skip to content</a>
    <header className={styles.header}>
      <Link href="/" className={styles.brand} aria-label="Bazaara Search">Bazaara<span>.</span></Link>
      <span className={styles.headerLabel}>Legal Center</span>
      <nav aria-label="Legal Center">
        <Link href="/policies" aria-current={active === 'policies' ? 'page' : undefined}>Policies</Link>
        <Link href="/search-data" aria-current={active === 'data' ? 'page' : undefined}>Search data</Link>
        <Link className={styles.backLink} href="/">Back to Search <span aria-hidden="true">↗</span></Link>
      </nav>
    </header>
    <main id="legal-content" className={styles.main}>{children}</main>
    <footer className={styles.footer}>
      <Link href="/" className={styles.brand}>Bazaara<span>.</span></Link>
      <p>Legal Policy Suite <span aria-hidden="true">·</span> Draft for legal review</p>
      <nav aria-label="Legal footer"><Link href="/policies">All policies</Link><Link href="/search-data">Search data</Link><a href="/legal/Bazaara-Legal-Policy-Suite.pdf" download>Download PDF <span aria-hidden="true">↓</span></a></nav>
    </footer>
  </div>;
}
