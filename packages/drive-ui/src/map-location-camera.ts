import {meters,type Point,type Fix} from './model';
export type LocationFocus={point:Point&Partial<Fix>;request:number};
export type LocationView={request:number;inside:boolean;settled:boolean};
export type MapPadding={top:number;bottom:number;left:number;right:number};
export function locationRadius(point:LocationFocus['point']){return Number.isFinite(point.accuracyMeters)&&point.accuracyMeters!>=0?Math.max(12,point.accuracyMeters!):12;}
export function insideLocation(point:LocationFocus['point'],centre:Pick<Point,'latitude'|'longitude'>){return meters(point,{...centre,label:''})<=locationRadius(point)+1;}
export function mapPadding(host:HTMLElement):MapPadding {
 const rect=host.getBoundingClientRect(),sheet=host.closest('.d-journey')?.querySelector('.d-trip-sheet')?.getBoundingClientRect();
 let bottom=24,right=24;
 if(sheet){if(sheet.width<rect.width*.65&&sheet.left>rect.left+rect.width*.25)right=Math.max(24,rect.right-sheet.left+20);else bottom=Math.max(24,rect.bottom-sheet.top+24);}
 return{top:24,left:24,right:Math.min(right,Math.max(24,rect.width-100)),bottom:Math.min(bottom,Math.max(24,rect.height-100))};
}
export function visibleMapCentre(host:HTMLElement):[number,number]{const p=mapPadding(host),r=host.getBoundingClientRect();return[(p.left+r.width-p.right)/2,(p.top+r.height-p.bottom)/2];}
export function reducedMapMotion(host:HTMLElement){return document.documentElement.dataset.driveSystemReducedMotion==='true'||!!host.closest('.d-reduced-motion')||window.matchMedia('(prefers-reduced-motion: reduce)').matches;}
export function locationCamera(point:Point,host:HTMLElement,reducedMotion:boolean){return {center:[point.longitude,point.latitude] as [number,number],zoom:16,duration:reducedMotion?0:900,padding:mapPadding(host),bearing:0,pitch:0};}
// A geographic accuracy circle uses metres rather than a fixed-size decorative halo.
export function accuracyPolygon(point:LocationFocus['point']){const coordinates:[number,number][]=[],r=locationRadius(point)/6371000,lat=point.latitude*Math.PI/180,lon=point.longitude*Math.PI/180;for(let i=0;i<=64;i++){const a=i*2*Math.PI/64,y=Math.asin(Math.sin(lat)*Math.cos(r)+Math.cos(lat)*Math.sin(r)*Math.cos(a)),x=lon+Math.atan2(Math.sin(a)*Math.sin(r)*Math.cos(lat),Math.cos(r)-Math.sin(lat)*Math.sin(y));coordinates.push([((x*180/Math.PI+540)%360)-180,y*180/Math.PI]);}return{type:'Feature' as const,properties:{},geometry:{type:'Polygon' as const,coordinates:[coordinates]}};}
export function wavingPickupSvg(){return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 56 84" aria-hidden="true"><path d="M28 53v27" fill="none" stroke="#fff" stroke-width="3"/><rect x="5" y="2" width="46" height="53" rx="15" fill="#fff" stroke="#15242c" stroke-width="2.5"/><circle cx="31" cy="17" r="5.5" fill="#15242c"/><path d="M24 27c1-3 11-3 13 0l2 14H26z" fill="#15242c"/><path d="M27 28c-9-1-13-7-12-16m20 18 8 6" fill="none" stroke="#15242c" stroke-width="5" stroke-linecap="round"/><path d="m9 12 1-5m10 4 3-4" fill="none" stroke="#075bff" stroke-width="2" stroke-linecap="round"/></svg>';}
