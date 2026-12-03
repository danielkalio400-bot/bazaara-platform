import test from 'node:test';import assert from 'node:assert/strict';
import {DRIVE_CELEBRATIONS,driveCelebrationDate,gregorianEaster,driveSeasonalPresentation} from '../../packages/contracts/src/drive-seasonal.ts';
import {programmeDate,programmeRelease} from '../../packages/contracts/src/drive-seasonal-programme.ts';
import {DRIVE_SEASONAL_ART_VERSION,DRIVE_SEASONAL_RULES_VERSION} from '../../packages/contracts/src/drive-seasonal-version.ts';
const p={market:'NG',version:2,state:'APPROVED',startsYear:2026,events:[...DRIVE_CELEBRATIONS],mothersDayRule:'MOTHERING_SUNDAY',artVersion:DRIVE_SEASONAL_ART_VERSION,rulesVersion:DRIVE_SEASONAL_RULES_VERSION};
test('Gregorian computation matches known early/late Easter and century dates',()=>{for(const [year,date]of [[2000,'04-23'],[2008,'03-23'],[2024,'03-31'],[2025,'04-20'],[2026,'04-05'],[2027,'03-28'],[2038,'04-25'],[2100,'03-28']])assert.equal(gregorianEaster(year),year+'-'+date);});
test('24 events resolve automatically for each approved future year with regional Mother rules',()=>{
 for(let year=2026;year<=2100;year++)for(const event of DRIVE_CELEBRATIONS){const date=programmeDate(event,p,year);assert.match(date,/^\d{4}-\d{2}-\d{2}$/);assert.equal(new Date(date).toISOString().slice(0,10),date);}
 assert.equal(programmeDate('mothers-day',p,2026),'2026-03-15');assert.equal(programmeDate('mothers-day',{...p,market:'GH',mothersDayRule:'SECOND_SUNDAY_MAY'},2026),'2026-05-10');assert.equal(programmeDate('independence-day',{...p,market:'GH'},2026),null);assert.equal(driveCelebrationDate('christmas-day','NG',2027),'2027-12-25');
});
test('local midnight, explicit withdrawals, regional rollback and incompatible assets are authoritative',()=>{
 const now=new Date('2026-09-29T23:00:00Z'),r=programmeRelease(p,[],'NG',now);assert.equal(r.event,'drivers-day');assert.equal(driveSeasonalPresentation(r,now).expiresAt,Date.parse('2026-09-30T23:00Z'));assert.equal(programmeRelease(p,[],'NG',new Date(+now-1)),null);assert.equal(programmeRelease(p,[],'NG',new Date('2026-09-30T23:00Z')).event,'independence-day');
 const withdrawn={id:'dated',version:1,event:'drivers-day',market:'NG',localDate:'2026-09-30',priority:99,state:'WITHDRAWN'};assert.equal(programmeRelease(p,[withdrawn],'NG',now),null);assert.equal(programmeRelease(p,[],'NG',now,true),null);assert.equal(programmeRelease({...p,artVersion:'unknown'},[],'NG',now),null);assert.equal(programmeRelease({...p,state:'DRAFT'},[],'NG',now),null);assert.equal(programmeRelease({...p,market:'GH'},[],'GH',now),null);
});

test('approved recurring priorities select a deterministic winner when Mothering Sunday overlaps Women’s Day',()=>{
 const at=new Date('2043-03-08T12:00Z');assert.equal(programmeDate('mothers-day',p,2043),'2043-03-08');assert.equal(programmeRelease({...p,priorities:{'womens-day':10,'mothers-day':1}},[],'NG',at).event,'womens-day');
});
