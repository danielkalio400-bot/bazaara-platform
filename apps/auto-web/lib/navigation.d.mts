import type {Route} from './records.mjs';
export type Fix={lat:number;lon:number;accuracy:number;at:number;heading:number|null;speed:number|null};
export type NavigationStep=Route['maneuvers'][number]&{index:number;start:number;end:number};
export type NavigationModel={route:Route;coordinates:[number,number][];cumulative:number[];length:number;steps:NavigationStep[];guidanceAvailable:boolean};
export type Progress={fix:Fix;progress:number;segment:number;offRoute:boolean;distanceFromRoute:number;remainingMeters:number;remainingSeconds:number;arrivalSince:number|null;arrivalCount:number;arrived:boolean;nextStep:NavigationStep|null;distanceToStep:number|null;guidanceAvailable:boolean};
export function navigationModel(route:Route):NavigationModel;
export function locationFix(position:GeolocationPosition,now?:number):Fix|null;
export function navigationProgress(model:NavigationModel,fix:Fix,previous?:Progress|null):Progress;
export function guidanceAnnouncement(progress:Progress):{key:string;text:string}|null;
