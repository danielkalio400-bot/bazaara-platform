import PublishedContent, { readContent, websiteMarket } from '../../components/PublishedContent';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Apple, ArrowUpRight, Globe2, Smartphone } from 'lucide-react';
import { PageHeading } from '../../components/Shared';
import { links } from '../../lib/site';
import type { DriveRelease } from '../../../../packages/contracts/src/drive-website-content';

export const metadata: Metadata = { title: 'Download Drive', description: 'Official rider and driver application releases.' };

function DownloadLink({ label, href, release, platform }: { label: string; href?: string; release?: DriveRelease; platform: 'ios' | 'android' | 'web' }) {
  const Icon = platform === 'ios' ? Apple : platform === 'web' ? Globe2 : Smartphone;
  const available = platform === 'web' ? href : release?.verifiedAt ? release.storeUrl : '';
  return available ? <a className="download-link" href={available} target="_blank" rel="noopener noreferrer">
    <Icon size={23} /><span>{label}<small>{release ? `Version ${release.version} · Released ${release.releaseDate}` : 'Open the web app'}</small></span><ArrowUpRight size={19} />
  </a> : <div className="download-link disabled" aria-disabled="true">
    <Icon size={23} /><span>{label}<small>{platform === 'web' ? 'Web address unavailable' : 'No verified public release for this market'}</small></span>
  </div>;
}

export default async function Download({ searchParams }: { searchParams: Promise<{ market?: string | string[] }> }) {
  const market = websiteMarket((await searchParams).market);
  const { sections } = await readContent(market);
  return <>
    <PageHeading eyebrow="DOWNLOAD DRIVE" title="Get Bazaara Drive" description={`Release availability for ${market === 'NG' ? 'Nigeria' : 'Ghana'}.`} />
    <section className="section"><div className="container">
      <nav aria-label="Release market"><Link href="/download?market=NG" aria-current={market === 'NG' ? 'page' : undefined}>Nigeria</Link> · <Link href="/download?market=GH" aria-current={market === 'GH' ? 'page' : undefined}>Ghana</Link></nav>
      <div className="downloads-grid">
        <article id="rider" className="download-card"><h2>Rider app</h2><div className="download-buttons">
          <DownloadLink platform="android" label="Rider · Google Play" release={sections['release-rider-android']?.release} />
          <DownloadLink platform="ios" label="Rider · App Store" release={sections['release-rider-ios']?.release} />
          <DownloadLink platform="web" label="Rider Web" href={links.riderWeb} />
        </div></article>
        <article id="driver" className="download-card download-card-dark"><h2>Driver app</h2><div className="download-buttons">
          <DownloadLink platform="android" label="Driver · Google Play" release={sections['release-driver-android']?.release} />
          <DownloadLink platform="ios" label="Driver · App Store" release={sections['release-driver-ios']?.release} />
          <DownloadLink platform="web" label="Driver Web" href={links.driverWeb} />
        </div></article>
      </div>
      <p><Link href="/help">Get help with downloads <ArrowUpRight size={17} /></Link></p>
    </div></section>
    <PublishedContent sections={['downloads']} market={market} />
  </>;
}
