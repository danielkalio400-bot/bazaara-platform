import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ArrowUpRight, FileWarning } from 'lucide-react';
import { legalArticles } from '../../../lib/site';
import { legalContent } from '../../../lib/legalContent';
import { PublishedArticle, readContent, websiteMarket } from '../../../components/PublishedContent';
import { driveWebsiteLegalSections } from '../../../../../packages/contracts/src/drive-website-content';

type Props = { params: Promise<{slug:string}>; searchParams: Promise<{ market?: string | string[] }> };
export function generateStaticParams() {return legalArticles.map(article => ({slug: article.slug}));}
async function findArticle({ params, searchParams }: Props) {
  const { slug } = await params;
  const market = websiteMarket((await searchParams).market);
  const section = driveWebsiteLegalSections.find(key => key === slug);
  if (!section) return { market };
  const { sections, versions } = await readContent(market);
  return { market, meta: legalArticles.find(article => article.slug === slug), published: sections[section], publishedAt: versions[section]?.publishedAt };
}
export async function generateMetadata(props: Props): Promise<Metadata> {
  const { meta, published } = await findArticle(props);
  return { title: published?.title ?? (meta ? `${meta.title} — Draft` : 'Policy not found'), robots: { index: false, follow: false } };
}
export default async function LegalArticle(props: Props) {
  const { market, meta, published, publishedAt } = await findArticle(props);
  const indexHref = `/legal?market=${market}`;
  if (published) return <><div className="container"><Link href={indexHref} className="back-link"><ArrowLeft size={18}/> All legal documents</Link></div><PublishedArticle content={published} legal publishedAt={publishedAt} /></>;
  if (!meta) notFound();
  const article = legalContent[meta.slug];
  return <section className="policy-page"><div className="container policy-shell"><Link href={indexHref} className="back-link"><ArrowLeft size={18}/> All legal documents</Link><div className="policy-head"><span className="eyebrow"><span className="eyebrow-dot"/>LEGAL / WORKING DRAFT</span><h1>{meta.title}</h1><p>{article.subtitle}</p><div className="policy-status"><FileWarning size={18}/> Not effective · Requires legal and operational review · No effective date assigned</div></div><div className="policy-body-grid"><aside className="policy-toc"><h3>On this page</h3>{article.sections.map((section,i)=><a key={i} href={`#section-${i+1}`}>{section.heading}</a>)}<Link href="/help">Need help? <ArrowUpRight size={15}/></Link></aside><article className="policy-prose"><div className="policy-callout"><strong>Important notice</strong><p>This is editorial draft content for a proposed website, not a final or binding legal policy. The operator’s identity, applicable terms and current practices have not been certified for publication.</p></div>{article.sections.map((section,i)=><section id={`section-${i+1}`} key={section.heading}><h2>{section.heading}</h2>{section.paragraphs.map((paragraph,j)=><p key={j}>{paragraph}</p>)}</section>)}<div className="policy-end"><p>End of working draft. Last editorial revision: 8 November 2026.</p><Link href={indexHref} className="text-link">Return to legal centre <ArrowUpRight size={17}/></Link></div></article></div></div></section>;
}
