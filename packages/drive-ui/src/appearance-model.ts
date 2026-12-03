import type {Settings} from './model';
export const ACCENTS=[{id:'blue',name:'Bazaara blue',hex:'#075bff'},{id:'green',name:'Forest',hex:'#137444'},{id:'teal',name:'Teal',hex:'#087b73'},{id:'purple',name:'Violet',hex:'#7141ce'},{id:'pink',name:'Orchid',hex:'#a32d75'},{id:'rose',name:'Rose',hex:'#b82d50'},{id:'amber',name:'Amber',hex:'#a64b00'},{id:'slate',name:'Slate',hex:'#4b6178'}] as const;
// Self-contained so this exact implementation can run in <head> before paint.
export function paintAppearance(input:Partial<Settings>,now=new Date(),dark=matchMedia('(prefers-color-scheme: dark)').matches){
 const s=input??{},schedule=s.themeSchedule;
 let night=s.appearance==='DARK'||s.appearance==='SYSTEM'&&dark;
 function minutes(v:string){const [h=0,m=0]=v.split(':').map(Number);return h*60+m;}
 function between(n:number,start:number,end:number){return start===end?false:start<end?n>=start&&n<end:n>=start||n<end;}
 if(schedule?.mode==='CUSTOM')night=between(now.getHours()*60+now.getMinutes(),minutes(schedule.darkAt),minutes(schedule.lightAt));
 if(schedule?.mode==='SUNSET'&&Number.isFinite(schedule.latitude)&&Number.isFinite(schedule.longitude)){
  // NOAA fractional-year solar equations; uses only the coarse location selected by the user.
  const rad=Math.PI/180,day=Math.floor((Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate())-Date.UTC(now.getUTCFullYear(),0,0))/86400000),g=2*Math.PI/((Date.UTC(now.getUTCFullYear()+1,0,1)-Date.UTC(now.getUTCFullYear(),0,1))/86400000)*(day-1+(now.getUTCHours()-12)/24);
  const eq=229.18*(.000075+.001868*Math.cos(g)-.032077*Math.sin(g)-.014615*Math.cos(2*g)-.040849*Math.sin(2*g));
  const dec=.006918-.399912*Math.cos(g)+.070257*Math.sin(g)-.006758*Math.cos(2*g)+.000907*Math.sin(2*g)-.002697*Math.cos(3*g)+.00148*Math.sin(3*g);
  const lat=schedule.latitude!*rad,cosH=(Math.cos(90.833*rad)-Math.sin(lat)*Math.sin(dec))/(Math.cos(lat)*Math.cos(dec));
  if(cosH>1)night=true;else if(cosH< -1)night=false;else {const angle=Math.acos(cosH)/rad,noon=720-4*schedule.longitude!-eq,utc=now.getUTCHours()*60+now.getUTCMinutes();const mod=(v:number)=>(v%1440+1440)%1440;night=!between(utc,mod(noon-angle*4),mod(noon+angle*4));}
 }
 const colors:Record<string,string>={blue:'#075bff',green:'#137444',teal:'#087b73',purple:'#7141ce',pink:'#a32d75',rose:'#b82d50',amber:'#a64b00',slate:'#4b6178'};
 const accent=colors[s.accentColor??'blue']??'#075bff';
 const root=document.documentElement;const nativeWindow=typeof window==='undefined'?null:window as Window&{__DRIVE_NATIVE__?:boolean;__DRIVE_VIEWPORT__?:{fontScale?:number}};if(nativeWindow?.__DRIVE_NATIVE__){root.dataset.driveNative='true';const fontScale=nativeWindow.__DRIVE_VIEWPORT__?.fontScale;if(typeof fontScale==='number'&&Number.isFinite(fontScale)&&fontScale>0)root.style.setProperty('--drive-device-font-scale',String(fontScale));}root.style.backgroundColor=night?(s.amoled?'#000000':'#101919'):'#ffffff';root.style.color=night?'#f0f5f5':'#172121';root.dataset.driveTheme=night?'dark':'light';root.dataset.driveAmoled=night&&s.amoled?'true':'false';root.style.colorScheme=night?'dark':'light';
 root.style.setProperty('--drive-accent',accent);root.style.setProperty('--text-scale',String(Math.max(.85,Math.min(1.4,s.textScale??(s.largeText?1.15:1)))));
 root.lang=s.language??'en-NG';root.dir=/^(ar|ur|he)(-|$)/.test(root.lang)?'rtl':'ltr';
 root.dataset.driveReduced=Boolean(s.reducedMotion||matchMedia('(prefers-reduced-motion: reduce)').matches)?'true':'false';
 return {night,accent};
}
export const APPEARANCE_CACHE='bazaara-drive:appearance:v2';
export const appearanceBootstrap=`(()=>{try{let s=JSON.parse(localStorage.getItem('${APPEARANCE_CACHE}')||'{}');(${paintAppearance.toString()})(s);}catch{document.documentElement.style.colorScheme=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';}})();`;
export function cacheAppearance(s:Partial<Settings>){try{const {appearance,accentColor,amoled,textScale,themeSchedule,largeText,reducedMotion,language}=s;localStorage.setItem(APPEARANCE_CACHE,JSON.stringify({appearance,accentColor,amoled,textScale,themeSchedule,largeText,reducedMotion,language}));}catch{}}
