import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ArrowUpRight, FileWarning } from 'lucide-react';
import { legalArticles } from '../../../lib/site';
import { legalContent } from '../../../lib/legalContent';

type Props = { params: Promise<{slug:string}> };
export function generateStaticParams() {return legalArticles.map(article => ({slug: article.slug}));}
export async function generateMetadata({params}:Props): Promise<Metadata> { const {slug}=await params;const info=legalArticles.find(x=>x.slug===slug);return {title: info ? `${info.title} — Draft` : 'Policy not found',robots: {index:false,follow:false}}; }
export default async function LegalArticle({params}:Props) {
  const {slug} = await params;
  const meta = legalArticles.find(x=>x.slug===slug);
  if (!meta) notFound();
  const article = legalContent[meta.slug];
  return <section className="policy-page"><div className="container policy-shell"><Link href="/legal" className="back-link"><ArrowLeft size={18}/> All legal documents</Link><div className="policy-head"><span className="eyebrow"><span className="eyebrow-dot"/>LEGAL / WORKING DRAFT</span><h1>{meta.title}</h1><p>{article.subtitle}</p><div className="policy-status"><FileWarning size={18}/> Not effective · Requires legal and operational review · No effective date assigned</div></div><div className="policy-body-grid"><aside className="policy-toc"><h3>On this page</h3>{article.sections.map((section,i)=><a key={i} href={`#section-${i+1}`}>{section.heading}</a>)}<Link href="/help">Need help? <ArrowUpRight size={15}/></Link></aside><article className="policy-prose"><div className="policy-callout"><strong>Important notice</strong><p>This is editorial draft content for a proposed website, not a final or binding legal policy. The operator’s identity, applicable terms and current practices have not been certified for publication.</p></div>{article.sections.map((section,i)=><section id={`section-${i+1}`} key={section.heading}><h2>{section.heading}</h2>{section.paragraphs.map((paragraph,j)=><p key={j}>{paragraph}</p>)}</section>)}<div className="policy-end"><p>End of working draft. Last editorial revision: 8 November 2026.</p><Link href="/legal" className="text-link">Return to legal centre <ArrowUpRight size={17}/></Link></div></article></div></div></section>;
}
