'use client';

import { useId, type ReactNode } from 'react';

/** Vector artwork stays crisp at any screen density, including 4K and 8K displays. */
export default function SearchAppIcon({ name }: { name: string }) {
  const id = useId().replace(/:/g, '');
  const violet = `url(#${id}-violet)`;
  const cyan = `url(#${id}-cyan)`;
  const ribbon = `url(#${id}-ribbon)`;
  const light = '#f1efff';
  const blue = '#4263ff';
  const purple = '#a839ff';
  const aqua = '#00e9ef';
  let artwork: ReactNode;

  switch (name) {
    case 'bazid':
      artwork = <><path d="M32 4 54 13v18c0 14-10 24-22 29C20 55 10 45 10 31V13Z" fill={violet}/><path d="m32 4 22 9v18c0 14-10 24-22 29V4Z" fill={cyan} opacity=".5"/><circle cx="32" cy="25" r="8" fill={light}/><path d="M19 43c1-7 6-10 13-10s12 3 13 10c-4 4-9 7-13 9-5-2-9-5-13-9Z" fill={light}/><path d="m13 15 19-8 19 8" stroke="#d4b7ff" strokeWidth="1.2" fill="none" opacity=".6"/></>;
      break;
    case 'search':
      artwork = <><circle cx="27" cy="27" r="18" fill="none" stroke={ribbon} strokeWidth="10"/><path d="m41 41 14 14" stroke={cyan} strokeWidth="10" strokeLinecap="round"/><path d="M15 23c1-7 7-11 13-11" fill="none" stroke="#e0c6ff" strokeWidth="2" strokeLinecap="round" opacity=".7"/></>;
      break;
    case 'bmap':
      artwork = <><path d="M32 3C18 3 9 12 9 25c0 17 23 36 23 36s23-19 23-36C55 12 46 3 32 3Z" fill={ribbon}/><path d="M32 3C18 3 9 12 9 25c0 8 6 18 11 24l23-43A25 25 0 0 0 32 3Z" fill={violet}/><circle cx="32" cy="25" r="8.5" fill={light}/><circle cx="32" cy="25" r="4.5" fill={blue}/></>;
      break;
    case 'bmail':
      artwork = <><rect x="5" y="12" width="54" height="41" rx="7" fill={cyan}/><path d="m6 49 20-18 6 4 6-4 20 18" fill={blue}/><path d="M5 17v-1a4 4 0 0 1 4-4h46a4 4 0 0 1 4 4v1L32 39Z" fill={violet}/><path d="m8 16 24 18 24-18" fill="none" stroke={light} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/><path d="m6 49 20-18m12 0 20 18" fill="none" stroke={light} strokeWidth="1" opacity=".25"/></>;
      break;
    case 'bazmeet':
      artwork = <><rect x="3" y="14" width="40" height="37" rx="9" fill={violet}/><path d="m42 25 16-10a3 3 0 0 1 4 3v30a3 3 0 0 1-4 3L42 41Z" fill={cyan}/><path d="M10 21h23" stroke="#d5aeff" strokeWidth="2" strokeLinecap="round" opacity=".65"/><path d="M16 27v14l12-7Z" fill={light}/></>;
      break;
    case 'news':
      artwork = <><path d="m12 5 45 7-6 44-44-6Z" fill={purple}/><path d="m8 14 43-6 6 45-43 6Z" fill={cyan}/><rect x="9" y="15" width="46" height="40" rx="4" fill={violet}/><rect x="15" y="23" width="13" height="17" rx="1.5" fill={light}/><path d="M34 24h14M34 31h14M34 38h10M15 46h33" fill="none" stroke={light} strokeWidth="3" strokeLinecap="round"/></>;
      break;
    case 'contacts':
      artwork = <><circle cx="32" cy="16" r="12" fill={cyan}/><path d="M10 56V45c0-12 9-19 22-19s22 7 22 19v11Z" fill={violet}/><path d="M32 26c13 0 22 7 22 19v11H32Z" fill={cyan} opacity=".65"/><path d="M15 49c0-8 4-13 10-15" stroke="#c8b2ff" strokeWidth="2" fill="none" strokeLinecap="round" opacity=".5"/></>;
      break;
    case 'box':
      artwork = <><path d="m32 5 26 14-26 15L6 19Z" fill={cyan}/><path d="M6 19v27l26 15V34Z" fill={violet}/><path d="m32 34 26-15v27L32 61Z" fill={ribbon}/><path d="m19 12 27 14v10l-7 4V30L13 16Z" fill={light} opacity=".76"/><path d="M32 36v21" stroke="#c1bdff" strokeWidth="1" opacity=".4"/></>;
      break;
    case 'calendar':
      artwork = <><rect x="8" y="9" width="48" height="48" rx="8" fill={cyan}/><path d="M8 17a8 8 0 0 1 8-8h32a8 8 0 0 1 8 8v9H8Z" fill={violet}/><path d="M20 6v10M44 6v10" stroke={light} strokeWidth="4" strokeLinecap="round"/><path d="M23 34h8l-7 7h4c7 0 7 11-1 11h-5M39 38l6-4v18" fill="none" stroke={light} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/></>;
      break;
    case 'docs':
      artwork = <><path d="M16 5h24l12 12v39a4 4 0 0 1-4 4H16a4 4 0 0 1-4-4V9a4 4 0 0 1 4-4Z" fill={violet}/><path d="M40 5v12h12Z" fill={cyan}/><path d="M22 28h20M22 36h20M22 44h15" stroke={light} strokeWidth="3.5" strokeLinecap="round"/><path d="M15 55h33" stroke={aqua} strokeWidth="1" opacity=".7"/></>;
      break;
    case 'sheets':
      artwork = <><path d="M16 5h24l12 12v39a4 4 0 0 1-4 4H16a4 4 0 0 1-4-4V9a4 4 0 0 1 4-4Z" fill={cyan}/><path d="M40 5v12h12Z" fill={blue}/><rect x="21" y="27" width="23" height="23" rx="1" fill="none" stroke={light} strokeWidth="2.5"/><path d="M21 35h23M21 43h23M29 27v23" stroke={light} strokeWidth="2.5"/></>;
      break;
    case 'bazlens':
      artwork = <><path d="M23 8H15a7 7 0 0 0-7 7v8M41 8h8a7 7 0 0 1 7 7v8" stroke={violet} strokeWidth="7" fill="none" strokeLinecap="round"/><path d="M8 41v8a7 7 0 0 0 7 7h8M41 56h8a7 7 0 0 0 7-7v-8" stroke={cyan} strokeWidth="7" fill="none" strokeLinecap="round"/><circle cx="32" cy="32" r="12" fill="none" stroke={ribbon} strokeWidth="7"/><circle cx="49" cy="49" r="4" fill={aqua}/></>;
      break;
    case 'translate':
      artwork = <><rect x="5" y="6" width="35" height="38" rx="5" fill={violet}/><path d="m26 22 26 1 6 34H28Z" fill={cyan}/><path d="M11 17h22M22 12v5M16 20c2 7 7 12 15 16M29 18c-2 8-7 13-15 18" stroke={light} strokeWidth="2.5" fill="none" strokeLinecap="round"/><path d="m35 49 6-17h2l6 17M37 44h10" stroke={light} strokeWidth="2.8" fill="none" strokeLinecap="round"/></>;
      break;
    case 'slides':
      artwork = <><rect x="6" y="9" width="52" height="39" rx="6" fill={violet}/><path d="M21 59h22M32 48v11" stroke={cyan} strokeWidth="5" strokeLinecap="round"/><path d="m27 19 16 10-16 10Z" fill={light}/><path d="M11 13h42" stroke="#d5b1ff" strokeWidth="1.2" opacity=".55"/></>;
      break;
    case 'forms':
      artwork = <><path d="M16 5h24l12 12v39a4 4 0 0 1-4 4H16a4 4 0 0 1-4-4V9a4 4 0 0 1 4-4Z" fill={violet}/><path d="M40 5v12h12Z" fill={cyan}/><circle cx="22" cy="28" r="2.5" fill={light}/><circle cx="22" cy="38" r="2.5" fill={light}/><circle cx="22" cy="48" r="2.5" fill={light}/><path d="M30 28h13M30 38h13M30 48h13" stroke={light} strokeWidth="3" strokeLinecap="round"/></>;
      break;
    case 'notes':
      artwork = <><path d="M10 8h43v35L37 59H10Z" fill={cyan}/><path d="M37 43h16L37 59Z" fill={violet}/><path d="M19 19h24M19 27h24M19 35h13" stroke={light} strokeWidth="3" strokeLinecap="round"/><path d="m37 6 8-4 16 32-8 4Z" fill={violet}/><path d="m53 38 2 8 6-12Z" fill={light}/></>;
      break;
    case 'tasks':
      artwork = <><circle cx="32" cy="32" r="24" fill="none" stroke={cyan} strokeWidth="9"/><path d="m18 31 10 10L53 13" fill="none" stroke={violet} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round"/></>;
      break;
    case 'projects':
      artwork = <><path d="M6 15a5 5 0 0 1 5-5h16l6 7h20a5 5 0 0 1 5 5v31H6Z" fill={violet}/><path d="M6 24h52v27a5 5 0 0 1-5 5H11a5 5 0 0 1-5-5Z" fill={cyan}/><rect x="14" y="31" width="9" height="16" rx="2" fill={light}/><rect x="28" y="31" width="9" height="10" rx="2" fill={light}/><rect x="42" y="31" width="9" height="20" rx="2" fill={light}/></>;
      break;
    case 'flow':
      artwork = <><path d="M12 16h21c15 0 15 24 0 24H12M39 40h12" fill="none" stroke={ribbon} strokeWidth="7" strokeLinecap="round"/><path d="m43 31 11 9-11 9" fill="none" stroke={cyan} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round"/><circle cx="12" cy="16" r="8" fill={violet}/><circle cx="12" cy="40" r="8" fill={cyan}/></>;
      break;
    case 'photos':
      artwork = <><path d="M32 7a13 13 0 0 1 13 13v12H32Z" fill={violet}/><path d="M57 32a13 13 0 0 1-13 13H32V32Z" fill={cyan}/><path d="M32 57a13 13 0 0 1-13-13V32h13Z" fill={ribbon}/><path d="M7 32a13 13 0 0 1 13-13h12v13Z" fill={blue}/><circle cx="32" cy="32" r="5" fill={light}/></>;
      break;
    case 'vault':
      artwork = <><rect x="6" y="7" width="52" height="50" rx="10" fill={violet}/><rect x="11" y="12" width="42" height="40" rx="6" fill={cyan}/><circle cx="34" cy="32" r="11" fill="none" stroke={light} strokeWidth="3"/><path d="M34 21v22M23 32h22M26 24l16 16M42 24 26 40" stroke={light} strokeWidth="2"/><circle cx="34" cy="32" r="5" fill={violet}/><path d="M14 19v7M14 38v7" stroke={light} strokeWidth="3" strokeLinecap="round"/></>;
      break;
    case 'bcloud':
      artwork = <><path d="M18 51C0 51 1 28 15 26c-1-18 25-26 34-7 17 0 23 32 3 32Z" fill={ribbon}/><path d="M15 26c2-10 12-17 21-13" fill="none" stroke="#e0beff" strokeWidth="2" strokeLinecap="round" opacity=".6"/><path d="M24 38h18m-9-9v18" stroke={light} strokeWidth="4" strokeLinecap="round"/></>;
      break;
    case 'bazshield':
      artwork = <><path d="M32 4 54 13v18c0 14-10 24-22 29C20 55 10 45 10 31V13Z" fill={cyan}/><path d="M32 4v56C20 55 10 45 10 31V13Z" fill={violet}/><path d="m21 32 8 8 15-18" fill="none" stroke={light} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round"/></>;
      break;
    case 'sites':
      artwork = <><rect x="5" y="9" width="54" height="46" rx="6" fill={cyan}/><path d="M11 9h42a6 6 0 0 1 6 6v8H5v-8a6 6 0 0 1 6-6Z" fill={violet}/><circle cx="12" cy="16" r="2" fill={light}/><circle cx="19" cy="16" r="2" fill={light}/><circle cx="26" cy="16" r="2" fill={light}/><rect x="13" y="30" width="17" height="17" rx="2" fill={light}/><path d="M37 32h14M37 39h14M37 46h10" stroke={light} strokeWidth="3" strokeLinecap="round"/></>;
      break;
    case 'boards':
      artwork = <><rect x="7" y="7" width="22" height="32" rx="4" fill={violet}/><rect x="35" y="7" width="22" height="22" rx="4" fill={cyan}/><rect x="7" y="45" width="22" height="12" rx="4" fill={blue}/><rect x="35" y="35" width="22" height="22" rx="4" fill={ribbon}/><path d="M13 15h10M13 22h7M41 15h10M41 43h10" stroke={light} strokeWidth="2.5" strokeLinecap="round"/></>;
      break;
    case 'spaces':
      artwork = <><ellipse cx="32" cy="32" rx="28" ry="13" transform="rotate(-35 32 32)" fill="none" stroke={cyan} strokeWidth="5"/><ellipse cx="32" cy="32" rx="28" ry="13" transform="rotate(35 32 32)" fill="none" stroke={violet} strokeWidth="5"/><path d="m32 17 4 11 11 4-11 4-4 11-4-11-11-4 11-4Z" fill={light}/></>;
      break;
    case 'learn':
      artwork = <><path d="m4 23 28-15 28 15-28 15Z" fill={violet}/><path d="M13 30v16c11 10 27 10 38 0V30L32 41Z" fill={cyan}/><path d="M58 25v22" stroke={light} strokeWidth="3" strokeLinecap="round"/><circle cx="58" cy="49" r="4" fill={purple}/><path d="m10 23 22-11 22 11" stroke="#debcff" strokeWidth="1" fill="none" opacity=".6"/></>;
      break;
    case 'home':
      artwork = <><path d="m6 28 26-23 26 23" fill="none" stroke={ribbon} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round"/><path d="M12 27v31h40V27L32 9Z" fill={violet}/><path d="M25 58V38h14v20" fill={cyan}/><rect x="18" y="28" width="7" height="7" rx="1" fill={light}/><rect x="39" y="28" width="7" height="7" rx="1" fill={light}/></>;
      break;
    case 'workspace':
      artwork = <><path d="M5 24a6 6 0 0 1 6-6h42a6 6 0 0 1 6 6v28a6 6 0 0 1-6 6H11a6 6 0 0 1-6-6Z" fill={violet}/><path d="M23 18v-6a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4v6" stroke={cyan} strokeWidth="5" fill="none"/><path d="M5 31h54v9H5Z" fill={cyan}/><rect x="27" y="29" width="10" height="15" rx="2" fill={light}/></>;
      break;
    case 'one':
      artwork = <><circle cx="32" cy="32" r="25" fill="none" stroke={ribbon} strokeWidth="8"/><path d="m27 24 7-6v28" stroke={light} strokeWidth="6" fill="none" strokeLinecap="round" strokeLinejoin="round"/><circle cx="50" cy="13" r="5" fill={aqua}/></>;
      break;
    case 'analytics':
      artwork = <><rect x="6" y="34" width="12" height="23" rx="4" fill={violet}/><rect x="26" y="22" width="12" height="35" rx="4" fill={ribbon}/><rect x="46" y="7" width="12" height="50" rx="4" fill={cyan}/><path d="m8 24 17-11 13 2L52 4" stroke={purple} strokeWidth="3" fill="none" strokeLinecap="round"/></>;
      break;
    case 'admin':
      artwork = <><path d="m27 5 10 0 2 8 6 3 8-3 5 9-6 6v8l6 6-5 9-8-3-6 3-2 8H27l-2-8-6-3-8 3-5-9 6-6v-8l-6-6 5-9 8 3 6-3Z" fill={ribbon}/><circle cx="32" cy="32" r="13" fill={violet}/><circle cx="32" cy="32" r="7" fill={light}/></>;
      break;
    case 'groups':
      artwork = <><circle cx="13" cy="22" r="7" fill={purple}/><circle cx="51" cy="22" r="7" fill={aqua}/><path d="M2 49V38c0-8 5-12 11-12s11 4 11 12v11Z" fill={violet}/><path d="M40 49V38c0-8 5-12 11-12s11 4 11 12v11Z" fill={cyan}/><circle cx="32" cy="17" r="10" fill={ribbon}/><path d="M16 57V43c0-10 6-16 16-16s16 6 16 16v14Z" fill={ribbon}/><path d="M22 44c0-5 2-8 6-10" stroke={light} strokeWidth="1.5" fill="none" strokeLinecap="round" opacity=".5"/></>;
      break;
    default:
      artwork = <path d="m32 6 24 14v27L32 60 8 47V20Z" fill={ribbon}/>;
  }

  return <svg className={`bz11-product-icon bz11-product-${name}`} width="48" height="48" viewBox="0 0 64 64"
    fill="none" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={`${id}-violet`} x1="6" y1="7" x2="55" y2="61" gradientUnits="userSpaceOnUse">
        <stop stopColor="#c757ff"/><stop offset=".43" stopColor="#a839ff"/><stop offset="1" stopColor="#4263ff"/>
      </linearGradient>
      <linearGradient id={`${id}-cyan`} x1="14" y1="8" x2="53" y2="58" gradientUnits="userSpaceOnUse">
        <stop stopColor="#00e9ef"/><stop offset=".45" stopColor="#16bfe8"/><stop offset="1" stopColor="#4263ff"/>
      </linearGradient>
      <linearGradient id={`${id}-ribbon`} x1="10" y1="7" x2="54" y2="57" gradientUnits="userSpaceOnUse">
        <stop stopColor="#a839ff"/><stop offset=".5" stopColor="#4263ff"/><stop offset="1" stopColor="#00e9ef"/>
      </linearGradient>
    </defs>
    {artwork}
  </svg>;
}
