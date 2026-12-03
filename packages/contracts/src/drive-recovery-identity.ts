export type AssignedVehicleIdentity={id:string;rideClass:'GO'|'COMFORT'|'XL'|'PREMIUM'|'TRAVELLERS';make:string;model:string;color:string;plateNumber:string;capacity:number};
export type AssignedIdentity={version:1;driverUserId:string;displayName:string;assignedAt:string;vehicle:AssignedVehicleIdentity};
function record(value:unknown):value is Record<string,unknown>{return Boolean(value&&typeof value==='object'&&!Array.isArray(value));}
const text=(value:unknown,max:number):value is string=>typeof value==='string'&&value.length>0&&value.length<=max;
// Shared whitelist for persisted assignment evidence and encrypted client cache.
// Returning fresh objects excludes private fields even on legacy event payloads.
export function parseAssignedIdentity(input:unknown):AssignedIdentity|null {
 if(!record(input)||input.version!==1||!text(input.driverUserId,160)||!text(input.displayName,160)||typeof input.assignedAt!=='string'||!Number.isFinite(Date.parse(input.assignedAt)))return null;
 if(new Date(input.assignedAt).toISOString()!==input.assignedAt||!record(input.vehicle))return null;
 const v=input.vehicle;
 if(!text(v.id,160)||!['GO','COMFORT','XL','PREMIUM','TRAVELLERS'].includes(String(v.rideClass))||!text(v.make,80)||!text(v.model,80)||!text(v.color,40)||!text(v.plateNumber,160)||typeof v.capacity!=='number'||!Number.isInteger(v.capacity)||v.capacity<1||v.capacity>12)return null;
 return {version:1,driverUserId:input.driverUserId,displayName:input.displayName,assignedAt:input.assignedAt,vehicle:{id:v.id,rideClass:v.rideClass as AssignedVehicleIdentity['rideClass'],make:v.make,model:v.model,color:v.color,plateNumber:v.plateNumber,capacity:v.capacity}};
}
