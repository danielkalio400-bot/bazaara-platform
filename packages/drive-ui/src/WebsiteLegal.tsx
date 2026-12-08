'use client';

import {DriveSkeleton} from './DriveSkeleton';
import { useEffect, useState } from 'react';
import { driveWebsiteDestination, driveWebsiteEntries } from '../../contracts/src/drive-website-links';
import { api, isNative, nativeCall, errorText } from './client';
import { Icon, Notice } from './ui';
import type { Role } from './model';

type Links = { links: Record<string, string | null>; states: Record<string, string> };
const labels: Record<string, string> = {
  draft: 'Working draft · preview only',
  published: 'Published policy',
  configured: 'Opens the configured policy',
  information: 'Opens the Drive website',
};

export default function WebsiteLegal({ role, only }: { role: Role; only?: 'achievements' }) {
  const [data, setData] = useState<Links | null>(null);
  const [error, setError] = useState('');
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let active = true;
    void api<Links>('/v1/drive/website-links?role=' + role).then(value => {
      if (active) setData(value);
    }).catch(error => { if (active) setError(errorText(error)); });
    return () => { active = false; };
  }, [role, attempt]);
  return <>
    {error && <><Notice error>{error}</Notice><button type="button" onClick={() => { setError(''); retry(attempt + 1); }}>Retry website links</button></>}
    {!data && !error && <DriveSkeleton label="Loading website links"/>}
    {data && <div className="da-card">
      {driveWebsiteEntries(role).filter(([id]) => !only || id === only).map(([id, title]) => {
        const localPortal = ['localhost', '127.0.0.1', '10.0.2.2', '[::1]'].includes(window.location.hostname);
        const href = driveWebsiteDestination(data.links[id], localPortal);
        const copy = <span className="da-row-copy"><strong>{title}</strong><small>{href ? labels[data.states?.[id] ?? 'information'] ?? labels.information : 'Unavailable'}</small></span>;
        return href ? <a className="da-row" key={id} href={href} target="_blank" rel="noopener noreferrer" onClick={event => {
          if (!isNative()) return;
          event.preventDefault();
          void nativeCall('website', { document: id }).catch(cause => setError(errorText(cause)));
        }}>{copy}<Icon name="chevron" /></a> : <div className="da-row" key={id}>{copy}</div>;
      })}
    </div>}
  </>;
}
