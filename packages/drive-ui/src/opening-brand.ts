import {DRIVE_SEASONAL_DESIGN} from '../../contracts/src/drive-seasonal-design';
import type {DriveCelebration} from '../../contracts/src/drive-seasonal';
/** Tint the existing cropped blue symbol. Its geometry and original image are unchanged. */
export function openingSymbolHue(event:DriveCelebration|null){
 if(!event)return '0deg';
 const hex=event==='drivers-day'?'#d79a2b':DRIVE_SEASONAL_DESIGN[event].accent;
 const [r,g,b]=[1,3,5].map(n=>parseInt(hex.slice(n,n+2),16)/255),max=Math.max(r!,g!,b!),min=Math.min(r!,g!,b!),delta=max-min;
 const hue=delta===0?210:60*(max===r?((g!-b!)/delta+6)%6:max===g?(b!-r!)/delta+2:(r!-g!)/delta+4);
 return (Math.round(hue-210))+'deg';
}
