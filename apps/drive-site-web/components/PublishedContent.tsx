import { cache } from 'react';
import type { DriveWebsiteContent, DriveWebsiteMarket, DriveWebsiteSection } from '../../../packages/contracts/src/drive-website-content';

type Publication = { sections: Partial<Record<DriveWebsiteSection, DriveWebsiteContent>>; versions: Partial<Record<DriveWebsiteSection, { id: string; publishedAt: string }>> };
const empty: Publication = { sections: {}, versions: {} };
export function websiteMarket(value?: string | string[]): DriveWebsiteMarket {
  return value === 'GH' || (value !== 'NG' && process.env.DRIVE_SITE_MARKET === 'GH') ? 'GH' : 'NG';
}
export function contentApiOrigin():URL|null{
 const configured=process.env.DRIVE_SITE_CONTENT_API_ORIGIN||(process.env.NODE_ENV==='development'?'http://127.0.0.1:4000':'');if(!configured)return null;
 try{const origin=new URL(configured),local=['localhost','127.0.0.1','[::1]'].includes(origin.hostname);return !origin.username&&!origin.password&&origin.pathname==='/'&&!origin.search&&!origin.hash&&(origin.protocol==='https:'||origin.protocol==='http:'&&local)?origin:null;}catch{return null;}
}
export const readContent = cache(async (market: DriveWebsiteMarket): Promise<Publication> => {
 const origin=contentApiOrigin();if(!origin)return empty;
 try {
    const url = new URL('/v1/drive/website-content', origin);
    url.searchParams.set('market', market);
    const response = await fetch(url, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(2500) });
    if (!response.ok) return empty;
    const data = await response.json();
    return data.market === market && data.sections && typeof data.sections === 'object'
      ? { sections: data.sections, versions: data.versions ?? {} } : empty;
  } catch { return empty; }
});

export async function publishedContent(section: DriveWebsiteSection) {
  return (await readContent(websiteMarket())).sections[section] ?? null;
}

export function PublishedArticle({ content, legal = false, publishedAt }: { content: DriveWebsiteContent; legal?: boolean; publishedAt?: string }) {
  return <article className="section surface-section">
    <div className="container">
      {legal ? <h1>{content.title}</h1> : <h2 className="section-heading">{content.title}</h2>}
      {publishedAt && <p>Published <time dateTime={publishedAt}>{publishedAt.slice(0, 10)}</time></p>}
      {content.achievementDate && <p>Milestone date <time dateTime={content.achievementDate}>{content.achievementDate}</time></p>}
      <div className="prose-side">{content.body.split(/\n\s*\n/).map((text, index) => <p key={index} style={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{text}</p>)}</div>
      {content.links.length > 0 && <ul>{content.links.map((link, index) => <li key={index}><a className="text-link" href={link.href}>{link.label}</a></li>)}</ul>}
    </div>
  </article>;
}

export default async function PublishedContent({ sections, market = websiteMarket() }: { sections: DriveWebsiteSection[]; market?: DriveWebsiteMarket }) {
  const published = await readContent(market);
  return sections.map(section => {
    const content = published.sections[section];
    return content ? <PublishedArticle key={section} content={section === 'downloads' ? { ...content, links: [] } : content} /> : null;
  });
}
