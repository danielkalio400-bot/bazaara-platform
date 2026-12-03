export type Checkpoint={name:string;lat:number;lon:number;at:string};
export function journeyPoints(raw:unknown):Checkpoint[];
export function sampleRoute(route:unknown,departure?:number):Checkpoint[];
export function routeWeatherURL(origin:string,route:unknown,departure?:number):string;
export function tripWeatherURL(origin:string,city:string,country?:string,date?:string):string;
