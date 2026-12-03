'use client';
import {useEffect,useState,type CSSProperties,type ReactNode} from 'react';
import {driveSeasonalPresentation,type DriveSeasonalRelease} from '../../../packages/contracts/src/drive-seasonal';
import {driveSeasonalVariables} from '../../../packages/contracts/src/drive-seasonal-design';
import {driveSeasonalArtworkURL,driveSeasonalSurfaceURL} from '../../../packages/contracts/src/drive-seasonal-art';
import {subscribeToDriveSeason} from '../../../packages/drive-ui/src/seasonal-subscription';
import './drive-security-season.css';
import MotionRuntime from '../../../packages/drive-ui/src/MotionRuntime';

/** Decorates the real BazID Security Center. No copied forms, credential state or approvals. */
export default function DriveSecuritySeason({children}:{children:ReactNode}){
 const [theme,setTheme]=useState<ReturnType<typeof driveSeasonalPresentation>>(null);
 useEffect(()=>subscribeToDriveSeason(async()=>{
  const response=await fetch('/api/drive-seasonal',{cache:'no-store'});
  if(!response.ok)throw Error('Season unavailable');
  return response.json() as Promise<{release:DriveSeasonalRelease|null}>;
 },setTheme,{cacheKey:'bazid-security'}),[]);
 return <div className="drive-security-season" data-celebration={theme?.event}
  style={theme?{...driveSeasonalVariables(theme.event),'--drive-seasonal-art':driveSeasonalArtworkURL(theme.event),'--drive-seasonal-watermark':driveSeasonalArtworkURL(theme.event,true),'--drive-seasonal-surface-art':driveSeasonalSurfaceURL(theme.event)} as CSSProperties:undefined}>
  <MotionRuntime/>{children}
 </div>;
}
