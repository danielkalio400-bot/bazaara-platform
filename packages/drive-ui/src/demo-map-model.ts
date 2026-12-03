import data from './demo-road-data.json';
import {meters,type Point,type Route} from './model';
import type {DemoSession} from './demo-ride-model';

type Road={geometry:Route['geometry'];distanceMeters:number;durationSeconds:number};
const roads=data as unknown as {pickup:{label:string};destinations:Record<string,Road&{label:string}>;approach:Road};
const lengths=new WeakMap<Route['geometry'],{cumulative:number[];total:number}>();
export const DEMO_PICKUP_LABEL=roads.pickup.label;
export function demoJourney(id:string):Route{return roads.destinations[id]??roads.destinations.university!;}
function point(coordinate:[number,number],label:string):Point{return{label,longitude:coordinate[0],latitude:coordinate[1]};}
export function pointAlongRoute(route:Route,fraction:number,label='Simulated demo driver'):Point{
 const coordinates=route.geometry.coordinates;
 let measured=lengths.get(route.geometry);
 if(!measured){const cumulative=[0];for(let i=1;i<coordinates.length;i++)cumulative.push(cumulative[i-1]!+meters(point(coordinates[i-1]!,''),point(coordinates[i]!,'')));measured={cumulative,total:cumulative.at(-1)??0};lengths.set(route.geometry,measured);}
 const amount=Number.isFinite(fraction)?Math.max(0,Math.min(1,fraction)):0;
 if(amount===0||measured.total===0)return point(coordinates[0]!,label);
 if(amount===1)return point(coordinates.at(-1)!,label);
 const target=amount*measured.total;let low=1,high=coordinates.length-1;
 while(low<high){const mid=(low+high)>>1;if(measured.cumulative[mid]!<target)low=mid+1;else high=mid;}
 const a=coordinates[low-1]!,b=coordinates[low]!,start=measured.cumulative[low-1]!,size=measured.cumulative[low]!-start,t=size>0?(target-start)/size:0;
 return point([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],label);
}
export function demoMapState(session:DemoSession,now:number){
 const journey=demoJourney(session.destination),label=roads.destinations[session.destination]?.label??roads.destinations.university!.label;
 const pickup=point(journey.geometry.coordinates[0]!,'Sample pickup: '+DEMO_PICKUP_LABEL),dropoff=point(journey.geometry.coordinates.at(-1)!,'Sample destination: '+label);
 if(session.stage==='ACCEPTED'){
  const fraction=session.dueAt===null?.4:1-(session.dueAt-now)/10000;
  return{pickup,dropoff:null,route:roads.approach,driver:pointAlongRoute(roads.approach,fraction)};
 }
 const driving=['IN_PROGRESS','DESTINATION','COMPLETED'].includes(session.stage),arrived=session.stage==='ARRIVED';
 return{pickup,dropoff,route:journey,driver:driving?pointAlongRoute(journey,session.progress):arrived?{...pickup,label:'Demo driver at sample pickup'}:null};
}
