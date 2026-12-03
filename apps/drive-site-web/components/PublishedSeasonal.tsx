"use client";

import { createContext, useContext, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { driveSeasonalPresentation, type DriveSeasonalRelease } from '../../../packages/contracts/src/drive-seasonal';
import { driveSeasonalArtworkURL,driveSeasonalSurfaceURL } from '../../../packages/contracts/src/drive-seasonal-art';
import { driveSeasonalVariables } from '../../../packages/contracts/src/drive-seasonal-design';
import { subscribeToDriveSeason } from '../../../packages/drive-ui/src/seasonal-subscription';

const SiteSeason = createContext<ReturnType<typeof driveSeasonalPresentation>>(null);

export function WebsiteSeasonalProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<ReturnType<typeof driveSeasonalPresentation>>(null);
  useEffect(() => subscribeToDriveSeason(async () => {
    const response = await fetch('/api/seasonal', { cache: 'no-store' });
    if (!response.ok) throw Error('Seasonal release unavailable');
    return response.json() as Promise<{ release: DriveSeasonalRelease | null }>;
  }, setTheme, { cacheKey: 'website' }), []);
  return <SiteSeason.Provider value={theme}>
    <div className="drive-site-season" data-celebration={theme?.event}
      style={theme ? {...driveSeasonalVariables(theme.event),'--drive-seasonal-art':driveSeasonalArtworkURL(theme.event),'--drive-seasonal-surface-art':driveSeasonalSurfaceURL(theme.event)} as CSSProperties : undefined}>{children}</div>
  </SiteSeason.Provider>;
}

export default function PublishedSeasonal() {
  const theme = useContext(SiteSeason);
  return theme ? <span className="drive-seasonal-note" style={{ borderInlineStartColor: theme.accent }}>{theme.label}</span> : null;
}
