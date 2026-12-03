import type {Announcement} from './core.mjs';
export function createCaptionGate(now?:()=>number):{accept(event:Announcement):{key:string;title:string;text:string}|null;clear():void};
