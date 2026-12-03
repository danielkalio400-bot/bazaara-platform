import Link from 'next/link';
import { ShoppingHeader } from '../../components/shopping-header';
import styles from '../marketplace/marketplace.module.css';
import Classifieds from './Classifieds';

export const metadata = { title: 'Classifieds' };

export default function ClassifiedsPage() {
  return <div className="shop-shell neon-shop">
    <ShoppingHeader />
    <main className={`shop-main ${styles.main}`}>
      <Link href="/marketplace">← Marketplace</Link>
      <h1>Classified listings</h1>
      <p>Browse listings by country and contact sellers directly. These listings use no Shopping checkout.</p>
      <Classifieds />
    </main>
  </div>;
}
