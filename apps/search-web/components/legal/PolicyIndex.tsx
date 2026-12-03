'use client';

import Link from 'next/link';
import { useState } from 'react';
import { legalPolicies } from '../../lib/legal-policies';
import styles from './legal.module.css';

export default function PolicyIndex() {
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('All policies');
  const groups = ['All policies', ...new Set(legalPolicies.map(policy => policy.group))];
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const results = legalPolicies.filter(policy => (group === 'All policies' || policy.group === group) &&
    (!normalizedQuery || [policy.title, policy.summary, ...policy.sections.flatMap(section => [section.title, ...section.paragraphs])].join(' ').toLocaleLowerCase().includes(normalizedQuery)));

  return <section className={styles.directory} aria-label="Policy directory">
    <div className={styles.directoryHead}>
      <h2>Find a policy</h2>
      <label className={styles.search}><span className={styles.srOnly}>Search policies</span><input type="search" placeholder="Search policies" value={query} onChange={event => setQuery(event.target.value)} /></label>
    </div>
    <div className={styles.filters} role="tablist" aria-label="Policy categories">{groups.map((item, index) => <button key={item} type="button" role="tab" tabIndex={group === item ? 0 : -1} aria-selected={group === item} aria-controls="policy-list" id={`policy-tab-${index}`} onClick={() => setGroup(item)} onKeyDown={event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? groups.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + groups.length) % groups.length;
      setGroup(groups[next] ?? 'All policies');
      (event.currentTarget.parentElement?.children[next] as HTMLButtonElement | undefined)?.focus();
    }}>{item}</button>)}</div>
    <p className={styles.resultCount} role="status">{results.length} {results.length === 1 ? 'policy' : 'policies'}{normalizedQuery ? ` matching "${query.trim()}"` : ''}</p>
    <div id="policy-list" role="tabpanel" aria-labelledby={`policy-tab-${groups.indexOf(group)}`}>
      {results.map(policy => <Link key={policy.slug} className={styles.policyRow} href={`/policies/${policy.slug}`}>
        <span className={styles.policyNumber}>{String(legalPolicies.indexOf(policy) + 1).padStart(2, '0')}</span>
        <span className={styles.policyText}><strong>{policy.title.replace(/^Bazaara /i, '')}</strong><span>{policy.summary}</span></span>
        <span className={styles.policyGroup}>{policy.group}</span><span className={styles.rowArrow} aria-hidden="true">↗</span>
      </Link>)}
      {results.length === 0 && <div className={styles.empty}><h3>No policies found</h3><p>Try a different phrase or category.</p><button type="button" className={styles.action} onClick={() => { setQuery(''); setGroup('All policies'); }}>Clear filters</button></div>}
    </div>
  </section>;
}
