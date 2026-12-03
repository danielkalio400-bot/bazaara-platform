'use client';

import { useState } from 'react';
import { directoryAreas, operationsDirectory, operationsAppsById } from '../../lib/operations-directory';
import { ConsoleIcon } from '../../../../packages/management-console/src/ConsoleIcon';

export default function AreasOverview({ overview = false }: { overview?: boolean }) {
  const [query, setQuery] = useState('');
  const matches = directoryAreas.filter(area => {
    const appNames = area.apps.map(id => operationsAppsById.get(id)?.name || id);
    return [area.name, area.responsibilities, ...appNames].join(' ').toLowerCase().includes(query.trim().toLowerCase());
  });
  return <section className="console-area-section">
    <div className="console-overview-heading">
      <div><h1>{overview ? 'Operations overview' : 'Operational areas'}</h1><p>Nigeria and Ghana</p></div>
      <div className="console-summary-cards">
        <div><ConsoleIcon name="apps" size={30} /><span><strong>{operationsDirectory.length}</strong><small>Operations apps</small></span></div>
        <div><ConsoleIcon name="areas" size={30} /><span><strong>{directoryAreas.length}</strong><small>Operational areas</small></span></div>
      </div>
    </div>
    <div className="console-area-toolbar">
      <h2>Operational areas</h2>
      <label className="console-inline-search"><ConsoleIcon name="search" size={16} />
        <span className="console-sr-only">Find an area or app</span>
        <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Find an area or app" />
      </label>
    </div>
    <div className="area-grid">{matches.map(area => (
      <a className="area-card has-launch" key={area.id} href={'/areas/' + area.id}>
        <ConsoleIcon name={area.id} size={30} />
        <div className="area-card-body">
          <div className="area-card-heading"><h3>{area.name}</h3></div>
          <p>{area.apps.map(id => operationsAppsById.get(id)?.name || id).join(' · ')}</p>
        </div>
        <div className="area-card-link">Open area <ConsoleIcon name="arrow" size={15} /></div>
      </a>
    ))}</div>
    {!matches.length && <p className="console-empty">No matching operational areas.</p>}
  </section>;
}
