import type { Metadata } from 'next';
import LegalShell from '../../components/legal/LegalShell';
import PolicyIndex from '../../components/legal/PolicyIndex';
import styles from '../../components/legal/legal.module.css';

export const metadata: Metadata = { title: 'Legal Center | Bazaara', description: 'Bazaara policies for AI, commerce, payments, developers and account protection. Draft for legal review.' };

export default function PoliciesPage() {
  return <LegalShell>
    <div className={styles.breadcrumb}><span>Bazaara</span><span aria-hidden="true">/</span><span>Legal Center</span></div>
    <section className={styles.intro}>
      <span className={styles.eyebrow}>Terms, standards &amp; your rights</span><h1>Bazaara Legal Center</h1>
      <p>The terms and standards behind the Bazaara ecosystem, from your first search to the services you use every day.</p>
      <div className={styles.actions}><a className={styles.action} href="/legal/Bazaara-Legal-Policy-Suite.pdf" download>Download policy suite <span aria-hidden="true">↓</span></a><span className={styles.draft}>Draft for legal review</span></div>
    </section>
    <aside className={styles.notice}><p><strong>Publication details are awaiting confirmation.</strong> This suite is a drafting template. The legal entity, registered address, effective dates, contacts and governing jurisdiction still need to be completed and reviewed.</p></aside>
    <PolicyIndex />
    <section className={styles.context}><h2>How these policies work together</h2><p>The general Bazaara Terms of Service and Privacy Policy remain the primary platform-wide documents. The policies in this suite supplement those general terms for specific services, features and regulated activities.</p><p>If a service-specific policy conflicts with a general term on the same subject, the more specific service policy should ordinarily govern that service, subject to applicable law and any mandatory consumer rights.</p><p>The uploaded suite does not include the primary Terms of Service or Privacy Policy. <a href="/search-data">Search data information</a> describes the current Search preview.</p></section>
  </LegalShell>;
}
