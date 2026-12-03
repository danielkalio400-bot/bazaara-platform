'use client';

import { createContext, useContext, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { driveSeasonalPresentation, driveSeasonalVariables, DRIVE_SEASONAL_DESIGN, type DriveSeasonalRelease } from '@bazaara/contracts';
import { api } from './client';
import { subscribeToDriveSeason } from './seasonal-subscription';
import './seasonal.css';
import {driveSeasonalArtworkURL,driveSeasonalSurfaceURL} from '@bazaara/contracts';

export function useDriveSeason(){return useContext(SeasonalContext);}

const SeasonalContext = createContext<ReturnType<typeof driveSeasonalPresentation>>(null);

export function DriveSeasonalProvider({ children,cacheScope='public' }: { children: ReactNode;cacheScope?:string }) {
  const [theme, setTheme] = useState<ReturnType<typeof driveSeasonalPresentation>>(null);
  useEffect(() => subscribeToDriveSeason(
    () => api<{ release: DriveSeasonalRelease | null }>('/v1/drive/seasonal'),
    setTheme,
    { cacheKey: (process.env.NEXT_PUBLIC_API_BASE_URL ?? 'local') + ':app:'+cacheScope },
  ), [cacheScope]);
  return <SeasonalContext.Provider value={theme}>
    <div className="d-seasonal-scope" data-drive-celebration={theme?.event}
      style={theme ? {...driveSeasonalVariables(theme.event),'--drive-seasonal-art':driveSeasonalArtworkURL(theme.event),'--drive-seasonal-watermark':driveSeasonalArtworkURL(theme.event,true),'--drive-seasonal-surface-art':driveSeasonalSurfaceURL(theme.event)} as CSSProperties : undefined}>
      {children}
    </div>
  </SeasonalContext.Provider>;
}

export default function SeasonalGreeting() {
  const theme = useContext(SeasonalContext);
  if (!theme) return null;
  return <span className="d-seasonal-note">
    <span aria-hidden="true">{DRIVE_SEASONAL_DESIGN[theme.event].ornament} </span>{theme.label}
  </span>;
}
