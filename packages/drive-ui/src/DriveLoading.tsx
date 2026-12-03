'use client';
import {Logo} from './ui';
import {openingSymbolHue} from './opening-brand';
import type {CSSProperties} from 'react';
import SeasonalWordmark from './SeasonalWordmark';
import {useDriveSeason} from './SeasonalGreeting';
/** Lives only in the existing pending state: never blocks or delays a ready map/trip. */
export default function DriveLoading({showOpening=true}:{showOpening?:boolean}){
 const theme=useDriveSeason();
 return <div className="d-loading d-loading-skeleton" role="status" aria-live="polite">
  {showOpening&&<div className="d-opening-brand" aria-hidden="true"><span className="d-opening-ornament"/><span className="d-opening-symbol" style={{'--drive-opening-hue':openingSymbolHue(theme?.event??null)} as CSSProperties}><Logo/></span><SeasonalWordmark/><span className="d-opening-line"/></div>}
  <span>Connecting to Drive…</span>
  {theme&&<small>{theme.label}</small>}
  <span className="d-skeleton-rows" aria-hidden="true"><i/><i/><i/></span>
 </div>;
}
