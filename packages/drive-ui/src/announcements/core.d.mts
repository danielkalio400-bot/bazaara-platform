import type {Script} from './catalog.mjs';
export type Announcement = Script & {id:string;key:string;expiresAt:number;rideId?:string|null;navigation?:boolean;valid?:()=>boolean;recording?:import('./seasonal.mjs').SeasonalRecording};
export function waitingWindow(detail:unknown,now:number):{start:number;minutes:number;elapsed:number;remaining:number}|null;
export function preciseNear(point:unknown,target:unknown,now:number,radius:number):boolean;
export function createTracker(options:{role:'RIDER'|'DRIVER';seen?:string[]}):{
 update(snapshot:{detail?:unknown;receipt?:unknown;offer?:unknown;point?:unknown;now?:number;settings?:unknown;historical?:boolean;pinShown?:boolean}):Announcement[];
 relevant(event:Announcement,now?:number):boolean;
};
export class AnnouncementQueue {
 constructor(play:(event:Announcement,signal:AbortSignal)=>Promise<unknown>,options?:{now?:()=>number;onError?:(error:unknown)=>void});
 enqueue(event:Announcement):void;
 setEnabled(enabled:boolean):void;
 clear():void;
 revalidate():void;
 whenIdle():Promise<void>;
}
