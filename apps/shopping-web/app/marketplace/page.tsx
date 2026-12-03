import Link from 'next/link';
import { ShoppingHeader } from '../../components/shopping-header';
import ProductApp from '../../../marketplace-web/components/ProductApp';
import styles from './marketplace.module.css';

export const metadata = { title: 'Marketplace' };

export default function MarketplacePage() {
  return <div className="shop-shell neon-shop">
    <ShoppingHeader />
    <main className={`shop-main ${styles.main}`}>
      <h1>Marketplace</h1>
      <nav className={styles.links} aria-label="Marketplace sections">
        <Link href="/search-results?vertical=SHOPPING">Products, stores and sellers →</Link>
        <Link href="/classifieds">Classified listings →</Link>
      </nav>
      <details className={styles.extensions}>
        <summary>My Workspace extensions</summary>
        <p>View and manage the private extensions saved under your BazID account.</p>
        <p><Link href="/account">Shopping account</Link></p>
        <ProductApp endpoint="/api/marketplace/extensions" embedded />
      </details>
    </main>
  </div>;
}
