import type { MetadataRoute } from 'next';
import { legalArticles, siteUrl } from '../lib/site';
export default function sitemap(): MetadataRoute.Sitemap {if(!siteUrl)return [];const pages=['','/riders','/drivers','/safety','/download','/about','/achievements','/celebrations','/help','/legal','/legal/acknowledgements',...legalArticles.map(x=>`/legal/${x.slug}`)];return pages.map(path=>({url:`${siteUrl}${path}`,changeFrequency:'monthly' as const,priority:path===''?1:0.6}));}
