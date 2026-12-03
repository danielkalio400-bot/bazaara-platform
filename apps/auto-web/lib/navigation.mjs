import {haversine} from './connected.mjs';
import {normalizeRoutes} from './records.mjs';
const rad=Math.PI/180,clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const longitudeDelta=(a,b)=>((a-b+540)%360)-180;
export function navigationModel(raw){
 const route=normalizeRoutes({routes:[raw]})[0],coordinates=route.geometry.coordinates,cumulative=[0];
 for(let i=1;i<coordinates.length;i++)cumulative.push(cumulative[i-1]+haversine({lon:coordinates[i-1][0],lat:coordinates[i-1][1]},{lon:coordinates[i][0],lat:coordinates[i][1]}));
 const length=cumulative.at(-1);if(length<5)throw Error('Choose a road route longer than five metres.');
 const steps=route.maneuvers.flatMap((step,index)=>Number.isInteger(step.beginShapeIndex)&&Number.isInteger(step.endShapeIndex)&&step.beginShapeIndex>=0&&step.endShapeIndex>=step.beginShapeIndex&&step.endShapeIndex<coordinates.length?[{...step,index,start:cumulative[step.beginShapeIndex],end:cumulative[step.endShapeIndex]}]:[]).sort((a,b)=>a.start-b.start||a.index-b.index);
 return {route,coordinates,cumulative,length,steps,guidanceAvailable:steps.length>0};
}
export function locationFix(position,now=Date.now()){
 const c=position?.coords,t=position?.timestamp;
 if(!c||!Number.isFinite(c.latitude)||Math.abs(c.latitude)>90||!Number.isFinite(c.longitude)||Math.abs(c.longitude)>180||!Number.isFinite(c.accuracy)||c.accuracy<0||!Number.isFinite(t)||t>now+2000||now-t>10000)return null;
 return {lat:c.latitude,lon:c.longitude,accuracy:c.accuracy,at:t,heading:Number.isFinite(c.heading)&&c.heading>=0&&c.heading<360?c.heading:null,speed:Number.isFinite(c.speed)&&c.speed>=0&&c.speed<100?c.speed:null};
}
/** Match to road segments, bounded around the previous position at intersections. */
export function navigationProgress(model,fix,previous=null){
 if(fix.accuracy>60)throw Error('Waiting for location accuracy within 60 m.');
 if(previous&&fix.at<=previous.fix.at)return previous;
 const elapsed=previous?(fix.at-previous.fix.at)/1000:0;
 const window=previous&&elapsed<=30?Math.max(120,elapsed*75+fix.accuracy*2):Infinity;
 let best=null;
 for(let i=1;i<model.coordinates.length;i++){
  const [alon,alat]=model.coordinates[i-1],[blon,blat]=model.coordinates[i],factor=Math.max(.00001,Math.cos(fix.lat*rad));
  const ax=longitudeDelta(alon,fix.lon)*111320*factor,ay=(alat-fix.lat)*111320,bx=ax+longitudeDelta(blon,alon)*111320*factor,by=(blat-fix.lat)*111320;
  const dx=bx-ax,dy=by-ay,t=clamp(-(ax*dx+ay*dy)/(dx*dx+dy*dy||1),0,1),distance=Math.hypot(ax+t*dx,ay+t*dy),progress=model.cumulative[i-1]+(model.cumulative[i]-model.cumulative[i-1])*t;
  if(previous&&Math.abs(progress-previous.progress)>window)continue;
  const score=distance+(previous?Math.abs(progress-previous.progress)*.003:0);
  if(!best||score<best.score)best={score,distance,progress,segment:i-1};
 }
 if(!best)throw Error('Location changed too far to match this road route.');
 const offRoute=best.distance>Math.max(45,fix.accuracy*1.5),progress=offRoute&&previous?previous.progress:best.progress,remainingGeometry=Math.max(0,model.length-progress),fraction=clamp(remainingGeometry/model.length,0,1);
 const nextStep=model.steps.find(step=>step.start>=progress-15)||null,distanceToStep=nextStep?Math.max(0,nextStep.start-progress):null;
 let seconds=model.route.durationSeconds*fraction;
 const timed=model.steps.filter(s=>Number.isFinite(s.durationSeconds)&&s.durationSeconds>=0);
 if(timed.length===model.steps.length&&timed.length&&Math.abs(timed.reduce((sum,s)=>sum+s.durationSeconds,0)-model.route.durationSeconds)<=Math.max(1,model.route.durationSeconds*.05))seconds=timed.reduce((sum,step)=>sum+(progress<=step.start?step.durationSeconds:progress>=step.end?0:step.durationSeconds*(step.end-progress)/Math.max(1,step.end-step.start)),0);
 const dest=model.coordinates.at(-1),toDestination=haversine(fix,{lon:dest[0],lat:dest[1]});
 const nearArrival=!offRoute&&remainingGeometry<30&&toDestination<25&&fix.accuracy<=35;
 const arrivalSince=nearArrival?(previous?.arrivalSince??fix.at):null;
 const arrivalCount=nearArrival?(previous?.arrivalCount||0)+1:0;
 return {fix,progress,segment:best.segment,offRoute,distanceFromRoute:best.distance,remainingMeters:model.route.distanceMeters*fraction,remainingSeconds:Math.max(0,seconds),arrivalSince,arrivalCount,arrived:arrivalCount>=2&&fix.at-arrivalSince>=1000,nextStep,distanceToStep,guidanceAvailable:model.guidanceAvailable};
}
export function guidanceAnnouncement(progress){
 if(progress.offRoute||progress.arrived||!progress.nextStep||progress.distanceToStep===null||progress.distanceToStep>300)return null;
 const d=progress.distanceToStep,stage=d<=20?'now':d<=65?'near':'ahead';
 return {key:progress.nextStep.index+':'+stage,text:stage==='now'?progress.nextStep.instruction:'In '+Math.max(10,Math.round(d/10)*10)+' metres, '+progress.nextStep.instruction};
}
