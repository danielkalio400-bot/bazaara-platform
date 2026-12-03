import type { Metadata } from 'next';
import { legalPolicies, legalPublicationChecklist, legalCenterRecommendations, legalSuiteMetadata, legalSuiteIntroduction, legalSuiteDescription } from '../../../lib/legal-policies';
import styles from '../../../components/legal/legal.module.css';

export const metadata: Metadata = { title: 'Bazaara Legal Policy Suite', description: 'Printable Bazaara Legal Policy Suite. Draft for legal review.' };

export default function PrintPolicySuite() {
  return <main className={styles.print}>
    <section className={styles.cover}>
      <span className={styles.brand}>Bazaara<span>.</span></span><span className={styles.eyebrow}>Legal Policy Suite</span>
      <h1>Legal Policy<br />Suite</h1>
      <p>{legalSuiteDescription}</p>
      <dl><dt>Legal entity</dt><dd>[Bazaara Technologies Ltd.]</dd><dt>Registered address</dt><dd>[Registered Address]</dd><dt>Effective date</dt><dd>[Date]</dd><dt>Last updated</dt><dd>[Date]</dd><dt>Legal contact</dt><dd>legal@[bazaara-domain]</dd><dt>Support</dt><dd>support@[bazaara-domain]</dd></dl>
      <aside className={styles.notice}><p><strong>Draft for legal review.</strong> {legalSuiteMetadata.notice}</p></aside>
    </section>
    <section className={styles.printContents}><span className={styles.eyebrow}>The policy directory</span><h2>Contents</h2>{legalPolicies.map((policy, index) => <a key={policy.slug} href={`#policy-${policy.slug}`}><span>{String(index + 1).padStart(2, '0')}</span>{policy.title}</a>)}<div className={styles.context}><h2>How these policies work together</h2>{legalSuiteIntroduction.map(paragraph => <p key={paragraph}>{paragraph}</p>)}</div></section>
    {legalPolicies.map((policy, index) => <article key={policy.slug} id={`policy-${policy.slug}`} className={`${styles.printPolicy} ${policy.number > 10 ? styles.shortPolicy : ''}`}><span className={styles.eyebrow}>{String(index + 1).padStart(2, '0')} / {policy.group}</span><h2>{policy.title}</h2>{policy.sections.map(section => <section key={section.id} className={styles.section}>{section.id.includes('.') && <h3><span>{section.id}</span>{section.title}</h3>}{section.paragraphs.map((paragraph, i) => <p key={i}>{paragraph}</p>)}</section>)}</article>)}
    <article className={styles.printPolicy}><span className={styles.eyebrow}>Appendix / Publication planning</span><h2>Recommended Bazaara Legal Center Structure</h2><section className={styles.section}><p>{legalCenterRecommendations.introduction}</p><h3>Suggested footer links</h3><p>{legalCenterRecommendations.footerLinks.join(' · ')}</p><h3>Recommended Legal Center pages</h3>{legalCenterRecommendations.pages.map(page => <p key={page}>{page}</p>)}<h3>Before publication</h3>{legalPublicationChecklist.map((item, index) => <p key={item}>{index + 1}. {item}</p>)}</section></article>
  </main>;
}
