'use client';

import { useMemo, useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';
import { faq } from '../lib/site';

export default function FAQ() {
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<number | null>(0);
  const matches = useMemo(() => faq.map((item, index) => ({...item,index})).filter(item => `${item.q} ${item.a}`.toLowerCase().includes(query.toLowerCase().trim())), [query]);
  return <><div className="faq-search"><Search size={20}/><input type="search" placeholder="Search questions..." aria-label="Search help questions" value={query} onChange={e => setQuery(e.target.value)}/>{query && <button onClick={() => setQuery('')} aria-label="Clear search"><X size={18}/></button>}</div><div className="faq-list">{matches.map(item => <div className="faq-item" key={item.q}><button type="button" aria-expanded={expanded === item.index} onClick={() => setExpanded(expanded === item.index ? null : item.index)}><span>{item.q}</span><ChevronDown className={expanded === item.index ? 'rotated' : ''} size={21}/></button>{expanded === item.index && <p>{item.a}</p>}</div>)}{matches.length === 0 && <div className="faq-empty"><h3>No matching questions</h3><p>Try a different search, such as payment, pickup or download.</p></div>}</div></>;
}
