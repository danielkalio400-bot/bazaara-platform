export function shouldTrackDriverLocation(profile:{userId:string;approvalStatus:string;availability:string}|null,ride:{driverUserId:string|null;status:string}|null){
 if(!profile)return false;
 if(profile.approvalStatus==='APPROVED'&&profile.availability==='ONLINE')return true;
 return Boolean(ride&&ride.driverUserId===profile.userId&&['DRIVER_ASSIGNED','DRIVER_ARRIVING','DRIVER_ARRIVED','WAITING','RIDER_VERIFIED','IN_PROGRESS'].includes(ride.status));
}
