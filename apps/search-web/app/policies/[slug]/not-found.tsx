import Link from 'next/link';
import LegalShell from '../../../components/legal/LegalShell';
import styles from '../../../components/legal/legal.module.css';

export default function PolicyNotFound() {
  return <LegalShell><section className={styles.intro}><span className={styles.eyebrow}>Legal Center</span><h1>Policy not found</h1><p>This policy is not available in the current suite.</p><Link className={styles.action} href="/policies">Browse all policies <span aria-hidden="true">→</span></Link></section></LegalShell>;
}
