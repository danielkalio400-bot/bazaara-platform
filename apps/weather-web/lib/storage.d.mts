import type {Place,Forecast,Settings} from './model.mjs';
type StorageLike={getItem:(key:string)=>string|null;setItem:(key:string,value:string)=>void};
export const KEYS:Record<keyof Settings,string>;
export function readSettings(storage:StorageLike,defaults:Settings):{data:Settings;error:string};
export function writeSetting(storage:StorageLike,key:keyof Settings,value:unknown):string;
export function cachedForecast(storage:StorageLike,place:Place,now?:number,model?:string):{place:Place;forecast:Forecast;at:number;model:string;source:string}|null;
export function storeForecast(storage:StorageLike,place:Place,forecast:Forecast,at?:number,metadata?:{model:string;source:string}):string;
