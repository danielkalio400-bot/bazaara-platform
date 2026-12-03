import {DRIVE_CELEBRATIONS,driveCelebrationDate,driveSeasonalLocalDate,activeDriveSeasonalRelease,type DriveCelebration,type DriveSeasonalMarket,type DriveSeasonalRelease,gregorianEaster} from './drive-seasonal';
import {DRIVE_SEASONAL_ART_VERSION,DRIVE_SEASONAL_RULES_VERSION} from './drive-seasonal-version';
export type SeasonalProgramme={market:DriveSeasonalMarket;version:number;state:string;startsYear:number;priorities?:Partial<Record<DriveCelebration,number>>;events:DriveCelebration[];mothersDayRule:'MOTHERING_SUNDAY'|'SECOND_SUNDAY_MAY';artVersion:string;rulesVersion:string};
export function programmeDate(event:DriveCelebration,programme:SeasonalProgramme,year:number){
 if(!Number.isInteger(year)||year<2000||year>9998)return null;
 let mothersDay:string|undefined;
 if(programme.mothersDayRule==='MOTHERING_SUNDAY'){const easter=gregorianEaster(year);if(easter){const d=new Date(easter+'T00:00:00Z');d.setUTCDate(d.getUTCDate()-21);mothersDay=d.toISOString().slice(0,10);}}
 else{const weekday=new Date(Date.UTC(year,4,1)).getUTCDay();mothersDay=year+'-05-'+String(8+(7-weekday)%7).padStart(2,'0');}
 return driveCelebrationDate(event,programme.market,year,{mothersDay});
}
export function programmeRelease(programme:SeasonalProgramme|null,overrides:DriveSeasonalRelease[],market:DriveSeasonalMarket,now:Date,suspended=false){
 if(suspended)return null;
 const today=driveSeasonalLocalDate(now,market),year=Number(today.slice(0,4)),candidates=[...overrides];
 if(programme?.state==='APPROVED'&&programme.market===market&&programme.startsYear<=year&&programme.artVersion===DRIVE_SEASONAL_ART_VERSION&&programme.rulesVersion===DRIVE_SEASONAL_RULES_VERSION){
  // An explicit approved or withdrawn dated override suppresses recurrence for that event.
  const replaced=new Set(overrides.filter(r=>r.market===market&&r.localDate===today).map(r=>r.event));
  for(const event of programme.events)if(DRIVE_CELEBRATIONS.includes(event)&&!replaced.has(event)&&programmeDate(event,programme,year)===today)candidates.push({id:`recurring:${market}:${today}:${event}`,version:programme.version,event,market,localDate:today,priority:programme.priorities?.[event]??0,state:'APPROVED',assetVersion:programme.artVersion});
 }
 return activeDriveSeasonalRelease(candidates,market,now,false);
}
