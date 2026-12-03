import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import LegalShell from '../../../components/legal/LegalShell';
import LegalPrintButton from '../../../components/legal/LegalPrintButton';
import styles from '../../../components/legal/legal.module.css';
import { legalPolicies } from '../../../lib/legal-policies';

type Props = { params: Promise<{ slug: string }> };
export function generateStaticParams() { return legalPolicies.map(({ slug }) => ({ slug })); }
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const policy = legalPolicies.find(item => item.slug === slug);
  return { title: `${policy?.title ?? 'Policy not found'} | Bazaara`, description: policy?.summary };
}
const anchor = (id: string) => `section-${id.replace(/[^a-zA-Z0-9-]/g, '-')}`;

export default async function PolicyPage({ params }: Props) {
  const { slug } = await params;
  const index = legalPolicies.findIndex(item => item.slug === slug);
  const policy = legalPolicies[index];
  if (!policy) notFound();
  const previous = legalPolicies[index - 1];
  const next = legalPolicies[index + 1];
  return <LegalShell>
    <div className={styles.breadcrumb}><Link href="/policies">All policies</Link><span aria-hidden="true">/</span><span>{policy.group}</span></div>
    <div className={styles.reader}>
      <aside className={styles.toc}><h2>IN THIS POLICY</h2><nav aria-label="Policy contents">{policy.sections.map(section => <a key={section.id} href={`#${anchor(section.id)}`}>{section.id.includes('.') ? `${section.id} ` : ''}{section.title}</a>)}</nav><details><summary>Contents · {policy.sections.length} {policy.sections.length === 1 ? 'section' : 'sections'}</summary><nav aria-label="Mobile policy contents">{policy.sections.map(section => <a key={section.id} href={`#${anchor(section.id)}`}>{section.id.includes('.') ? `${section.id} ` : ''}{section.title}</a>)}</nav></details></aside>
      <article className={styles.article}>
        <header className={styles.intro}><span className={styles.eyebrow}>{policy.group}</span><h1>{policy.title}</h1><p>{policy.summary}</p><div className={styles.actions}><span className={styles.draft}>Draft for legal review</span><LegalPrintButton /></div></header>
        <aside className={styles.notice}><p>This policy is part of the draft Bazaara Legal Policy Suite. Effective and last-updated dates are awaiting confirmation.</p></aside>
        {policy.sections.map(section => <section className={styles.section} key={section.id} id={anchor(section.id)}><h2>{section.id.includes('.') && <span>{section.id}</span>}{section.title}</h2>{section.paragraphs.map((paragraph, i) => <p key={i}>{paragraph}</p>)}</section>)}
        <nav className={styles.nextPolicy} aria-label="Other policies">{previous && <Link href={`/policies/${previous.slug}`}><small>← Previous policy</small>{previous.title}</Link>}{next && <Link href={`/policies/${next.slug}`}><small>Next policy →</small>{next.title}</Link>}</nav>
      </article>
    </div>
  </LegalShell>;
}
