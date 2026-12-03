import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowUpRight, FileText, ShieldAlert } from 'lucide-react';
import { Eyebrow, PageHeading } from '../../components/Shared';
import { readContent, websiteMarket } from '../../components/PublishedContent';
import { legalArticles } from '../../lib/site';
import { driveWebsiteLegalSections, driveWebsiteSections } from '../../../../packages/contracts/src/drive-website-content';

export const metadata: Metadata = { title: 'Legal & Policies', description: 'Browse Bazaara Drive policies and notices.' };

export default async function Legal({ searchParams }: { searchParams: Promise<{ market?: string | string[] }> }) {
  const market = websiteMarket((await searchParams).market);
  const { sections } = await readContent(market);
  const documents = driveWebsiteLegalSections.flatMap(slug => {
    const published = sections[slug];
    const draft = legalArticles.find(article => article.slug === slug);
    if (!published && !draft) return [];
    return [{ slug, title: published?.title ?? draft?.title ?? driveWebsiteSections[slug], published: !!published, summary: published ? 'Current published document' : draft?.summary }];
  });
  return <>
    <PageHeading eyebrow="LEGAL & POLICIES" title="Bazaara Drive documents" description={market === 'GH' ? 'Ghana' : 'Nigeria'} />
    <section className="section"><div className="container">
      <nav aria-label="Legal market"><Link href="/legal?market=NG" aria-current={market === 'NG' ? 'page' : undefined}>Nigeria</Link> · <Link href="/legal?market=GH" aria-current={market === 'GH' ? 'page' : undefined}>Ghana</Link></nav>
      {documents.some(document => !document.published) && <div className="legal-warning"><ShieldAlert size={26} /><div><strong>Working drafts are not effective policies</strong><p>Only documents marked Published are approved for this market.</p></div></div>}
      <div className="section-top compact-top"><div><Eyebrow>DOCUMENT LIBRARY</Eyebrow><h2>Browse the documents.</h2></div></div>
      <div className="policy-grid">
        {documents.map(document => <Link key={document.slug} href={`/legal/${document.slug}?market=${market}`} className="policy-card">
          <FileText size={25} /><h3>{document.title}</h3><p>{document.summary}</p>
          <span className="policy-cta">{document.published ? 'Published' : 'View working draft'} <ArrowUpRight size={17}/></span>
        </Link>)}
        <Link href="/legal/acknowledgements" className="policy-card"><FileText size={25}/><h3>Acknowledgements</h3><p>Map data and software credits.</p><span className="policy-cta">View credits <ArrowUpRight size={17}/></span></Link>
      </div>
    </div></section>
  </>;
}
