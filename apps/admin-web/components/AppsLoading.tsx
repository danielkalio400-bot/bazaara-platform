import styles from './apps-loading.module.css';

export function AppsLoading() {
  return <section className={styles.loading} aria-label="Apps & launch loading" aria-busy="true">
    <p role="status">Loading apps and launch settings…</p>
    <div className={styles.filters} aria-hidden="true"><span/><span/><span/></div>
    <div className={styles.grid} aria-hidden="true">
      {[0,1,2,3,4,5].map(card=><div className={styles.card} key={card}><i/><span/><span/></div>)}
    </div>
  </section>;
}
