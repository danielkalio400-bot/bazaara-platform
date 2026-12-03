export type Coordinate = {lat:number;lon:number};
export type Route = {id:string;distanceMeters:number;durationSeconds:number;geometry:{type:'LineString';coordinates:number[][]};maneuvers?:{instruction:string;distanceMeters:number}[];provenance?:{attribution:string}};
export function coordinates(value:unknown):Coordinate|null;
export function validPoint(point:unknown):boolean;
export function normaliseRoutes(data:any):Route[];
export function routeSummary(route?:Route|null):{minutes:number;km:string;source:string}|null;
export type SavedTrip={id:string;name:string;origin:string;destination:string;created:string};
export function safeStoredTrips(value:unknown):SavedTrip[];
