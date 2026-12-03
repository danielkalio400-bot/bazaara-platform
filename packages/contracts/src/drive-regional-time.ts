import {DRIVE_SEASONAL_ZONES,type DriveSeasonalMarket} from './drive-seasonal';

/** Interpret an Operations datetime-local value in the selected market, never the operator's browser zone. */
export function driveRegionalInstant(value:string,market:DriveSeasonalMarket):string{
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)||!Object.hasOwn(DRIVE_SEASONAL_ZONES,market))throw Error('Enter a valid regional date and time.');
 const [year,month,day,hour,minute]=value.split(/[-T:]/).map(Number) as [number,number,number,number,number];
 if(year<2000||year>9998||month<1||month>12||day<1||hour>23||minute>59)throw Error('Enter a valid regional date and time.');
 const wall=Date.UTC(year,month-1,day,hour,minute);
 const format=new Intl.DateTimeFormat('en-GB',{timeZone:DRIVE_SEASONAL_ZONES[market],year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const parts=(at:number)=>{const p=format.formatToParts(at);return Object.fromEntries(p.filter(row=>row.type!=='literal').map(row=>[row.type,Number(row.value)]));};
 const p=parts(wall),offset=Date.UTC(p.year!,p.month!-1,p.day!,p.hour!,p.minute!)-wall,result=wall-offset,check=parts(result);
 if(check.year!==year||check.month!==month||check.day!==day||check.hour!==hour||check.minute!==minute)throw Error('The regional calendar date or time is invalid.');
 return new Date(result).toISOString();
}
