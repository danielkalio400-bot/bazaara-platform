import type {Announcement} from './core.mjs';
export function createPreviewAudio(options:{enqueue:(event:Announcement)=>void;revalidate:()=>void;unlock:()=>Promise<boolean>;onActive?:()=>void;onUnlocked?:(ok:boolean)=>void;onError?:(error:unknown)=>void;now?:()=>number}):{
 begin:()=>void;stop:()=>void;isActive:()=>boolean;owns:(event:Announcement)=>boolean;update:(stage:string,progress?:number)=>void;test:(id?:'system.test'|'rider.trip_started')=>void;dispose:()=>void;
};
