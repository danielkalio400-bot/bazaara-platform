import FeatureEntry from '../../../packages/internet-ui/src/expanded/FeatureEntry';
import './internet-neon-v6.css';
import './internet-research-v8.css';
import type { Metadata } from 'next';
import './globals.css';

import '../../../packages/internet-ui/src/native-refresh.css';
export const metadata: Metadata = {
  title: 'BAZAARA Search — Search built for people',
  description: 'Search the web, explore images, and discover your next possibility with Bazaara Search.',
  robots: { index: false, follow: false }, // Alpha must not be indexed until deployment is approved.
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body className="internet-product-page">{children}<FeatureEntry product="search"/></body></html>;
}
