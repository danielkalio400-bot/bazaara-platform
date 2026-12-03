import {parseAssignedIdentity,type AssignedIdentity,type AssignedVehicleIdentity} from '@bazaara/contracts';
export type {AssignedIdentity};
export function captureAssignedIdentity(driverUserId:string,displayName:string|null,selected:Omit<AssignedVehicleIdentity,'rideClass'>&{rideClass:string},assignedAt:Date):AssignedIdentity|null {
 return parseAssignedIdentity({version:1,driverUserId,displayName:displayName?.trim().slice(0,160)||'Driver',assignedAt:assignedAt.toISOString(),vehicle:selected});
}
// Never infer a historical assigned vehicle from a later profile. The latest
// assignment event must itself contain a valid snapshot for this exact driver.
export function readAssignedIdentity(driverUserId:string|null,events:readonly {type:string;payload:unknown}[]):AssignedIdentity|null {
 if(!driverUserId)return null;
 const last=events.findLast(event=>event.type==='DRIVER_ASSIGNED');
 if(!last||!last.payload||typeof last.payload!=='object')return null;
 const captured=parseAssignedIdentity((last.payload as {assignment?:unknown}).assignment);
 return captured?.driverUserId===driverUserId?captured:null;
}
