import roads from './demo-road-data.json';
export type DemoStage='ROUTE'|'CONFIRM'|'MATCHING'|'ACCEPTED'|'ARRIVED'|'IN_PROGRESS'|'DESTINATION'|'COMPLETED'|'CANCELLED';
export type DemoClass='GO'|'COMFORT'|'XL';
export const DEMO_ACCEPT_MS=30000;
export const DEMO_DRIVE_MS=30000;
export const DEMO_PICKUP_PIN='2468',DEMO_DROPOFF_PIN='1357';
export const DEMO_DESTINATIONS=Object.entries(roads.destinations).map(([id,place])=>({id,label:place.label,distance:(place.distanceMeters/1000).toFixed(1)+' km',minutes:Math.max(1,Math.round(place.durationSeconds/60))}));
export const DEMO_FARES:Record<DemoClass,number>={GO:290000,COMFORT:390000,XL:520000};
export type DemoSession={stage:DemoStage;destination:string;rideClass:DemoClass;autoplay:boolean;bookedAt:number|null;dueAt:number|null;startedAt:number|null;progress:number;pinVerified:boolean;rating:number;notice:string};
export function newDemo():DemoSession{return{stage:'ROUTE',destination:'university',rideClass:'GO',autoplay:true,bookedAt:null,dueAt:null,startedAt:null,progress:0,pinVerified:false,rating:0,notice:''};}
export function demoDestination(id:string){return DEMO_DESTINATIONS.find(item=>item.id===id)??DEMO_DESTINATIONS[0]!;}
export function confirmDemo(s:DemoSession):DemoSession{return s.stage==='ROUTE'?{...s,stage:'CONFIRM',notice:''}:s;}
export function bookDemo(s:DemoSession,now:number):DemoSession{return s.stage==='CONFIRM'&&Number.isFinite(now)?{...s,stage:'MATCHING',bookedAt:now,dueAt:now+DEMO_ACCEPT_MS,notice:''}:s;}
export function arriveDemo(s:DemoSession,now:number):DemoSession{return s.stage==='ACCEPTED'?{...s,stage:'ARRIVED',dueAt:s.autoplay?now+12000:null,notice:''}:s;}
export function startDemo(s:DemoSession,pin:string,now:number):DemoSession{
 if(s.stage!=='ARRIVED')return s;
 if(pin!==DEMO_PICKUP_PIN)return{...s,notice:'Use the demo pickup PIN 2468 to start this simulated trip.'};
 return{...s,stage:'IN_PROGRESS',startedAt:now,dueAt:now+DEMO_DRIVE_MS,progress:0,pinVerified:true,notice:''};
}
export function endDemo(s:DemoSession,pin:string):DemoSession{
 if(s.stage!=='DESTINATION')return s;
 if(pin!==DEMO_DROPOFF_PIN)return{...s,notice:'Use the demo drop-off PIN 1357 to finish this simulated trip.'};
 return{...s,stage:'COMPLETED',dueAt:null,progress:1,notice:''};
}
export function setDemoAutoplay(s:DemoSession,on:boolean,now:number):DemoSession{
 return{...s,autoplay:on,dueAt:s.stage==='ACCEPTED'?(on?now+10000:null):s.stage==='ARRIVED'?(on?now+12000:null):s.stage==='DESTINATION'?(on?now+8000:null):s.dueAt};
}
export function cancelDemo(s:DemoSession):DemoSession{return['MATCHING','ACCEPTED','ARRIVED'].includes(s.stage)?{...s,stage:'CANCELLED',dueAt:null,notice:''}:s;}
export function advanceDemo(input:DemoSession,now:number):DemoSession{
 if(!Number.isFinite(now))return input;let s=input;
 // Deadline-based progression also works after a tab has been in the background.
 for(let steps=0;steps<6;steps++){
  if(s.stage==='IN_PROGRESS'&&s.startedAt!==null){const progress=Math.max(0,Math.min(1,(now-s.startedAt)/DEMO_DRIVE_MS));s={...s,progress};}
  if(s.dueAt===null||now<s.dueAt)break;const due=s.dueAt;
  if(s.stage==='MATCHING')s={...s,stage:'ACCEPTED',dueAt:s.autoplay?due+10000:null};
  else if(s.stage==='ACCEPTED'&&s.autoplay)s=arriveDemo(s,due);
  else if(s.stage==='ARRIVED'&&s.autoplay)s=startDemo(s,DEMO_PICKUP_PIN,due);
  else if(s.stage==='IN_PROGRESS')s={...s,stage:'DESTINATION',progress:1,dueAt:s.autoplay?due+8000:null};
  else if(s.stage==='DESTINATION'&&s.autoplay)s=endDemo(s,DEMO_DROPOFF_PIN);
  else break;
 }
 return s;
}
