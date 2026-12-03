import {DRIVE_CELEBRATIONS,type DriveCelebration} from './drive-seasonal';
import {DRIVE_SEASONAL_DESIGN} from './drive-seasonal-design';

/** Code-native ornaments derived from the reference directions. Brand marks stay unchanged.
 * These locally bundled assets never execute remote SVG or contain customer/trip information.
 * Final visual approval is recorded separately from schedule approval. */
export {DRIVE_SEASONAL_ART_VERSION} from './drive-seasonal-version';
const star='<path d="m80 12 4 14 14 4-14 4-4 14-4-14-14-4 14-4z"/>';
const heart='<path d="M80 84 40 47C10 15 61 1 80 29c19-28 70-14 40 18Z"/>';
const flower='<g transform="translate(80 50)"><ellipse rx="13" ry="33"/><ellipse rx="13" ry="33" transform="rotate(60)"/><ellipse rx="13" ry="33" transform="rotate(120)"/><circle r="10" fill="#d79a2b"/></g><path d="M81 79v26m0-12q29-22 34-8-16 16-34 8" fill="none"/>';
const palm='<path d="M30 105Q74 40 135 10M54 73Q15 53 17 31q36 5 48 29M72 52Q53 19 66 8q26 8 23 32M93 35q4-30 23-30 12 19-6 24M54 73q26-4 54 12-12 16-61 2M73 52q30-9 52 3-6 18-63 10" fill="none"/>';
const gift='<path d="M31 44h98v55H31zm-7-20h112v23H24z"/><path d="M79 25v75M79 24C25 27 42-14 79 24c39-38 54 3 0 0" fill="none" stroke="#d79a2b" stroke-width="7"/>';
const book='<path d="M80 95Q43 71 16 81V22q30-7 64 16 34-23 64-16v59q-27-10-64 14Z"/><path d="M80 38v57M29 37q20-3 38 9M29 50q20-3 38 9m29-13q18-12 35-9m-35 22q18-12 35-9" fill="none" stroke="#fff"/>';
const flag='<path d="M27 106V11M30 14q36-19 100 4v65q-62-23-100-4Z" fill="none"/><path d="M30 14q18-9 33-9v65q-18 0-33 9Zm66-7q20 4 34 11v65q-20-8-34-11Z" fill="#16804f"/><path d="M63 5q16-1 33 2v65q-17-3-33-2Z" fill="#fff"/>';
const fireworks='<g fill="none"><path d="M80 49V6m0 92V61M68 53H24m112 0H92M70 42 40 12m80 82L90 64M69 64 40 94m80-82L91 42M56 42l-9-4m56 27 9 4M68 28l-4-9m28 69 4 9M57 65l-9 4m55-27 9-4M68 80l-4 9m28-61 4-9"/><circle cx="80" cy="53" r="5" fill="#d79a2b"/></g>';
const tree='<path d="m80 9-28 31h15L41 70h20L30 98h100L99 70h20L93 40h15Z" fill="#20613c"/><path d="M80 98v12M50 84l61-15M63 55l32-12" fill="none" stroke="#d79a2b" stroke-width="5"/><g fill="#c42d40"><circle cx="66" cy="73" r="5"/><circle cx="94" cy="88" r="5"/></g>';
export const DRIVE_SEASONAL_MOTIFS:Record<DriveCelebration,string>={
 'new-year':fireworks,
 valentines:heart,
 'womens-day':flower+'<path d="M122 72v32m-10-10h20" fill="none"/>',
 'mothers-day':flower,
 'april-fools':'<path d="m27 78-9-48 39 16 24-37 25 37 38-16-12 48Z"/><g fill="#d79a2b"><circle cx="18" cy="28" r="7"/><circle cx="81" cy="9" r="7"/><circle cx="144" cy="28" r="7"/></g>',
 'palm-sunday':palm,
 'good-friday':'<path d="M70 11h20v28h30v19H90v47H70V58H40V39h30Z"/><path d="M15 104q65-25 130 0" fill="none"/>',
 'easter-sunday':'<path d="M80 12c-42 0-75 88 0 88s42-88 0-88Z"/><path d="m49 55 16 10 15-10 15 10 16-10M46 79h68" fill="none" stroke="#fff"/>',
 'easter-monday':palm+'<circle cx="26" cy="18" r="9" fill="#d79a2b"/>',
 'workers-day':'<path d="m61 12 38 0 4 17 17 9 17-4 16 29-14 12-1 20-17 10-15-10-18 7-8 13-32-9 1-18-13-13-16-3 1-31 17-6 8-15Z"/><circle cx="80" cy="63" r="23" fill="#fff"/>',
 'africa-day':'<path d="m55 9 45 3 15 16 25 10-14 17-14 7-12 35-20 12-14-31-20-13-18-29Z"/><path d="m13 91 9-9 9 9 9-9 9 9m66-1 9-9 9 9 9-9 9 9" fill="none" stroke="#d79a2b"/>',
 'childrens-day':'<ellipse cx="48" cy="36" rx="23" ry="28"/><ellipse cx="104" cy="49" rx="23" ry="28" fill="#d79a2b"/><path d="M48 64q-21 20 5 44M104 77q-21 15-10 32" fill="none"/>',
 'fathers-day':'<path d="M71 46 20 21v70l51-25m18-20 51-25v70L89 66Z"/><rect x="66" y="41" width="28" height="31" rx="8" fill="#d79a2b"/>',
 'democracy-day':flag,
 'friendship-day':heart+'<path d="m40 90 40-29 40 29" fill="none" stroke="#d79a2b"/>',
 'youth-day':'<circle cx="79" cy="21" r="12"/><path d="m22 26 38 36 11 44h19l11-44 37-36-10-9-39 31H70L32 17Z"/>',
 'independence-day':flag+'<path d="m147 8 2 9 9 2-9 2-2 9-2-9-9-2 9-2Z" fill="#d79a2b"/>',
 'teachers-day':book,
 halloween:'<g stroke="#f7f8ff" fill="none" stroke-width="1.3"><path d="M160 0H99m61 0v64m0-64-45 45M160 0l-17 57M160 0l-57 17M149 0q-1 10 11 11M136 0q-1 23 24 24M120 0q1 39 40 40M104 0q1 55 56 56"/></g><path d="M73 37q-5-22 13-25" fill="none" stroke="#22c55e" stroke-width="6"/><ellipse cx="78" cy="73" rx="48" ry="32" fill="#ff7a00" stroke="#d79a2b"/><path d="m53 70 10-14 8 16m14 0 8-16 10 14M52 85l12 9 15-7 13 7 12-9" fill="#0b0b0b" stroke="#0b0b0b"/><path d="M127 49v24m-8 2 8-2 8 2m-19 9 11-11 11 11m-9-12 9-7m-13 7-9-7" fill="none" stroke="#6a00ff"/><circle cx="127" cy="75" r="5" fill="#0b0b0b"/>',
 'christmas-eve':tree+'<path d="M6 105h148" stroke="#fff" stroke-width="7"/>',
 'christmas-day':tree+star,
 'boxing-day':gift,
 'new-years-eve':fireworks+'<path d="M20 106q60-32 120 0" fill="none" stroke="#fff"/>',
 'drivers-day':'<path d="M42 11h76v24q0 40-38 40T42 35ZM80 75v21M55 102h50M42 22H21v11q0 25 27 25m70-36h21v11q0 25-27 25" fill="none" stroke-width="7"/><path d="m80 22 5 11 13 1-10 8 3 13-11-7-11 7 3-13-10-8 13-1Z" fill="#d79a2b"/>',
};
export function driveSeasonalArtwork(event:DriveCelebration,watermark=false):string {
 if(!DRIVE_CELEBRATIONS.includes(event))return '';
 const d=DRIVE_SEASONAL_DESIGN[event];
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 116" opacity="${watermark?'.10':'1'}" fill="${d.accent}" stroke="${d.secondary}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">${DRIVE_SEASONAL_MOTIFS[event]}</svg>`;
}
export function driveSeasonalArtworkURL(event:DriveCelebration,watermark=false):string {
 const svg=driveSeasonalArtwork(event,watermark);return svg?`url("data:image/svg+xml,${encodeURIComponent(svg)}")`:'none';
}

/** Decorative composition for an existing header or idle card. No remote bytes or UI text. */
export function driveSeasonalSurfaceArtwork(event:DriveCelebration):string{
 if(!DRIVE_CELEBRATIONS.includes(event))return '';
 const d=DRIVE_SEASONAL_DESIGN[event];
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 160" fill="none"><defs><linearGradient id="wash"><stop stop-color="${d.background}" stop-opacity="0"/><stop offset="1" stop-color="${d.background}"/></linearGradient><linearGradient id="ribbon"><stop stop-color="${d.secondary}" stop-opacity="0"/><stop offset=".7" stop-color="${d.secondary}" stop-opacity=".38"/><stop offset="1" stop-color="${d.accent}" stop-opacity=".12"/></linearGradient></defs><path fill="url(#wash)" d="M0 0h480v160H0z"/><path d="M65 143Q210 63 480 125v35H65Z" fill="url(#ribbon)"/><path d="M174 155Q337 107 480 142" stroke="${d.secondary}" stroke-opacity=".35"/><g transform="translate(318 8) scale(1.15)" fill="${d.accent}" stroke="${d.secondary}" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">${DRIVE_SEASONAL_MOTIFS[event]}</g><g fill="${d.secondary}" opacity=".4"><circle cx="304" cy="34" r="2"/><circle cx="283" cy="94" r="1.5"/><circle cx="461" cy="18" r="2"/></g></svg>`;
}
export function driveSeasonalSurfaceURL(event:DriveCelebration):string{
 const svg=driveSeasonalSurfaceArtwork(event);return svg?`url("data:image/svg+xml,${encodeURIComponent(svg)}")`:'none';
}
