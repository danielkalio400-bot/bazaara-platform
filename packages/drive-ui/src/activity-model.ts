import type {Detail} from './model';
export type TripPurpose='PERSONAL'|'WORK';
export type ActivityRide=Detail&{amounts:{chargedMinor:number|null;returnedMinor:number|null;driverEarningsMinor:number|null;settled:boolean};rating:number|null;canRate:boolean};
export type ActivityPage={rides:ActivityRide[];nextCursor:string|null};
export type ActivityFilters={status:'ALL'|'COMPLETED'|'CANCELLED'|'ACTIVE';purpose:'ALL'|TripPurpose;start:string;end:string};
export const EMPTY_FILTERS:ActivityFilters={status:'ALL',purpose:'ALL',start:'',end:''};
export function filterCount(f:ActivityFilters){return Number(f.status!=='ALL')+Number(f.purpose!=='ALL')+Number(!!(f.start||f.end));}
export function activityPath(f:ActivityFilters,cursor?:string|null){const q=new URLSearchParams({role:'RIDER',limit:'20',status:f.status,purpose:f.purpose});if(f.start)q.set('from',new Date(f.start+'T00:00:00').toISOString());if(f.end){const end=new Date(f.end+'T00:00:00');end.setDate(end.getDate()+1);q.set('to',end.toISOString());}if(cursor)q.set('cursor',cursor);return '/v1/drive/activity?'+q.toString();}
export function activityGroups(rides:ActivityRide[]){const result:{key:string;title:string;rides:ActivityRide[]}[]=[];for(const ride of rides){const date=new Date(ride.ride.createdAt),key=date.getFullYear()+'-'+date.getMonth();let group=result[result.length-1];if(group?.key!==key){group={key,title:date.toLocaleDateString(undefined,{month:'long',year:'numeric'}),rides:[]};result.push(group);}group.rides.push(ride);}return result;}
export function appendActivity(old:ActivityRide[],next:ActivityRide[]){const ids=new Set(old.map(r=>r.ride.id));return [...old,...next.filter(r=>!ids.has(r.ride.id))];}
export function statusLabel(status:string){return ({COMPLETED:'Completed',CANCELLED:'Cancelled',REQUESTED:'Scheduled',MATCHING:'Finding a driver',DRIVER_ASSIGNED:'Driver assigned',DRIVER_ARRIVING:'Driver arriving',DRIVER_ARRIVED:'Driver arrived',WAITING:'Waiting',RIDER_VERIFIED:'Ready to go',IN_PROGRESS:'In progress'} as Record<string,string>)[status]??'Trip details';}
