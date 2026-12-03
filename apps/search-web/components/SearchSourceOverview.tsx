'use client';

import { useId, useState } from 'react';

type Source = { title: string; url: string; displayUrl: string; description: string; thumbnail?: string | null };

export default function SearchSourceOverview({ results, onListen, newTab }: {
  results: Source[];
  onListen: (text: string) => void;
  newTab: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const source = results[0];
  if (!source) return null;

  return <article className="bzs-source-brief bz12-overview" aria-label="Source overview">
    <div className="bzs-brief-label">
      <span className="bzs-brief-spark" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="m12 1 3 8 8 3-8 3-3 8-3-8-8-3 8-3Z"/></svg></span>
      <span>Source overview</span>
      <span className="bzs-evidence-badge">Live sources</span>
    </div>
    <div className="bz12-overview-content">
      {source.thumbnail && <img className="bz12-overview-image" src={source.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer"/>}
      <div className="bz12-overview-heading">
        <button className="bz12-overview-listen" type="button" aria-label="Read source excerpt aloud" onClick={() => onListen(`${source.title}. ${source.description}`)}>
          <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m11 4-5 4H3v8h3l5 4V4Z"/><path d="M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/></svg>
        </button>
        <h2><a href={source.url} target={newTab ? '_blank' : '_self'} rel="noopener noreferrer" referrerPolicy="no-referrer">{source.title}</a></h2>
      </div>
      <p>{source.description || 'Open the original source to read more.'}</p>
      <div className="bzs-source-chips">{results.slice(0,3).map((result, index) => <a key={`${result.url}-${index}`} href={result.url} target={newTab ? '_blank' : '_self'} rel="noopener noreferrer" referrerPolicy="no-referrer"><span className="bzs-domain-dot">{result.displayUrl[0]?.toUpperCase()}</span>{result.displayUrl}</a>)}</div>
      <small className="bz12-overview-note">Excerpts from published sources.</small>
    </div>
    {results.length > 1 && <>
      {expanded && <div className="bz12-overview-details" id={detailsId}>{results.slice(1,3).map((result, index) => <section key={`${result.url}-${index}`}><h3><a href={result.url} target={newTab ? '_blank' : '_self'} rel="noopener noreferrer" referrerPolicy="no-referrer">{result.title}</a></h3><p>{result.description || 'Open this source to explore more.'}</p><small>{result.displayUrl}</small></section>)}</div>}
      <button className="bz12-overview-toggle" type="button" aria-expanded={expanded} aria-controls={expanded ? detailsId : undefined} onClick={() => setExpanded(value => !value)}>{expanded ? 'Show less' : 'Show more'}<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={expanded ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'}/></svg></button>
    </>}
  </article>;
}
