'use client';
import {useEffect,useState,type CSSProperties,type ReactNode} from 'react';
import {driveSeasonalPresentation,type DriveSeasonalRelease} from '../../contracts/src/drive-seasonal';
import {driveSeasonalVariables} from '../../contracts/src/drive-seasonal-design';
import {driveSeasonalSurfaceURL} from '../../contracts/src/drive-seasonal-art';
import {subscribeToDriveSeason} from '../../drive-ui/src/seasonal-subscription';
import './drive-visual-scope.css';
/** Optional approved public branding; never carries staff records or changes authorization. */
export default function DriveVisualScope({children}:{children:ReactNode}){
 const [theme,setTheme]=useState<ReturnType<typeof driveSeasonalPresentation>>(null);
 useEffect(()=>subscribeToDriveSeason(async()=>{const response=await fetch('/api/drive-seasonal',{cache:'no-store'});if(!response.ok)throw Error('Branding unavailable');return response.json() as Promise<{release:DriveSeasonalRelease|null}>;},setTheme,{cacheKey:'drive-management'}),[]);
 return <div className="drive-management-visuals" data-drive-celebration={theme?.event} style={theme?{...driveSeasonalVariables(theme.event),'--drive-seasonal-surface-art':driveSeasonalSurfaceURL(theme.event)} as CSSProperties:undefined}>{children}</div>;
}
