'use client';

import styles from './legal.module.css';

export default function LegalPrintButton() {
  return <button className={styles.action} type="button" onClick={() => window.print()} title="Print this policy">Print <span aria-hidden="true">↗</span></button>;
}
