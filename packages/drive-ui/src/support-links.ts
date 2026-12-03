import {issues,type SupportTopic} from './support-content';
export const SUPPORT_OPEN='bazaara-drive:support-open';
declare global{interface Window{__DRIVE_FOREGROUND__?:boolean;}}
export const SUPPORT_VISIBILITY='bazaara-drive:audio-visibility';
export function supportVisible(){return document.visibilityState!=='hidden'&&window.__DRIVE_FOREGROUND__!==false;}
export const SUPPORT_REFRESH='bazaara-drive:support-refresh';
export type SupportEntry={kind:'case';caseId:string}|{kind:'trip';rideId:string;topic?:SupportTopic;issue?:string};
const validId=(id:unknown):id is string=>typeof id==='string'&&/^[a-zA-Z0-9-]{1,100}$/.test(id);
export function supportEntry(value:unknown):SupportEntry|null{
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const v=value as Record<string,unknown>;
 if(v.kind==='case'&&validId(v.caseId))return{kind:'case',caseId:v.caseId};
 if(v.kind!=='trip'||!validId(v.rideId))return null;
 if(v.topic!==undefined&&(typeof v.topic!=='string'||!Object.hasOwn(issues,v.topic)))return null;
 const topic=v.topic as SupportTopic|undefined;
 if(v.issue!==undefined&&(!topic||typeof v.issue!=='string'||!issues[topic].some(issue=>issue.id===v.issue)))return null;
 return{kind:'trip',rideId:v.rideId,...(topic?{topic}:{}),...(typeof v.issue==='string'?{issue:v.issue}:{})};
}
export function supportEntryKey(entry:SupportEntry){return entry.kind==='case'?'case:'+entry.caseId:'trip:'+entry.rideId+':'+(entry.topic??'')+':'+(entry.issue??'');}
export function requestTripSupport(rideId:string,topic?:SupportTopic,issue?:string){const entry=supportEntry({kind:'trip',rideId,topic,issue});if(!entry)throw Error('Choose a valid trip support topic.');window.dispatchEvent(new CustomEvent(SUPPORT_OPEN,{detail:entry}));}
export function requestCaseSupport(caseId:string){const entry=supportEntry({kind:'case',caseId});if(!entry)throw Error('Invalid case reference.');window.dispatchEvent(new CustomEvent(SUPPORT_OPEN,{detail:entry}));}
