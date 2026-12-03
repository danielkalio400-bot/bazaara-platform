import WebAppearance from "../../../packages/app-shell/src/WebAppearance";
import "../../../packages/app-shell/src/appearance.css";
import MotionRuntime from '../../../packages/drive-ui/src/MotionRuntime';
import '../../../packages/drive-ui/src/route-fallback.css';
import PublishedContent from '../components/PublishedContent';
import type { Metadata, Viewport } from 'next';
import './globals.css';
import './brand-theme.css';
import './bolt-structure.css';
import Navigation from '../components/Navigation';
import Footer from '../components/Footer';
import { siteUrl } from '../lib/site';
import { publishedContent } from '../components/PublishedContent';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
 const seo = await publishedContent('seo');
 return {
  ...(siteUrl ? { metadataBase: new URL(siteUrl) } : {}),
  title: { default: seo?.title ?? 'Bazaara Drive — Your city. More possibilities.', template: '%s | Bazaara Drive' },
  description: seo?.body ?? 'Drive by Bazaara: rider and driver experiences, trip safety, Wallet-connected fares, progress, official downloads and policies.',
  applicationName: 'Bazaara Drive',
  robots: { index: false, follow: false }, // Preview: turn on only after approved legal content, links and company identity.
  openGraph: { title: 'Bazaara Drive', description: 'Your city. Your way.', type: 'website', siteName: 'Bazaara Drive' },
 };
}
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#08112D' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><WebAppearance app="drive-site"/><MotionRuntime/><a href="#main" className="skip-link">Skip to content</a><Navigation/><main id="main">{children}<PublishedContent sections={["disclosures"]} /></main><Footer/></body></html>;
}
