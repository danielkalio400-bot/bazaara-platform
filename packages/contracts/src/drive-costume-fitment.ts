/** Match verified vehicle names without loose substrings or invented model aliases. */
export const normalizeDriveVehicleName=(value:string)=>value.trim().normalize('NFKC').replace(/\s+/g,' ').toLowerCase();
export type DrivePublicFitment={id:string;makeKey:string;modelKey:string;yearFrom:number;yearTo:number};
export function driveVehicleFitsCostume(kit:{requiresVehicleFitment?:boolean;fitments?:DrivePublicFitment[]},vehicle:{make:string;model:string;modelYear?:number|null;modelYearVerified?:boolean}){
 return !kit.requiresVehicleFitment||Boolean(vehicle.modelYearVerified&&vehicle.modelYear&&kit.fitments?.some(row=>row.makeKey===normalizeDriveVehicleName(vehicle.make)&&row.modelKey===normalizeDriveVehicleName(vehicle.model)&&row.yearFrom<=vehicle.modelYear!&&row.yearTo>=vehicle.modelYear!));
}
