import type { Metadata, Viewport } from 'next';
import './globals.css';
import Navigation from '../components/Navigation';
import Footer from '../components/Footer';
import { siteUrl } from '../lib/site';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: 'Bazaara Drive — Your city. Your way.', template: '%s | Bazaara Drive' },
  description: 'Discover Bazaara Drive. Explore rides, driver opportunities, safety, app downloads and official information.',
  applicationName: 'Bazaara Drive',
  robots: { index: false, follow: false }, // Preview: turn on only after approved legal content, links and company identity.
  openGraph: { title: 'Bazaara Drive', description: 'Your city. Your way.', type: 'website', siteName: 'Bazaara Drive' },
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#F6F8F7' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><a href="#main" className="skip-link">Skip to content</a><Navigation/><main id="main">{children}</main><Footer/></body></html>;
}
