import test from 'node:test';
import assert from 'node:assert/strict';
import {dateError,nightCount,quoteFor,priceCeiling,validDate,validReservation,validators,readStored,writeStored,parseImport,mergeData,exportData,calendarFor,safeURL} from '../lib/booking.mjs';

const profile={name:'Demo Traveler',email:'traveler@example.com',notifications:true};
const reservation={id:'BZ-test',listingId:'s1',category:'stays',name:'Demo Traveler',email:'traveler@example.com',checkin:'2030-02-01',checkout:'2030-02-04',guests:2,rooms:1,total:460,status:'confirmed',bookedAt:'2026-10-15T12:00:00Z'};
const note={id:'note-1',title:'A saved reservation',destination:'Lagos',date:'2030-02-01',end:'2030-02-04',detail:'Arrival notes',reference:'ABC',url:'https://example.com/booking',createdAt:'2026-10-15T12:00:00Z'};
const data=()=>({favorites:['s1'],reservations:[{...reservation}],preferences:{...profile},notes:[{...note}]});

test('Room count changes the base, fee and final estimate',()=>{
  assert.deepEqual(quoteFor({category:'stays',price:142},'2030-02-01','2030-02-04',2,2),{valid:true,n:3,rooms:2,base:852,fees:68,total:920});
});
test('Car rentals charge by day; experiences and flights charge by person',()=>{
  assert.equal(quoteFor({category:'cars',price:48},'2030-02-01','2030-02-04',4,4).base,144);
  assert.equal(quoteFor({category:'experiences',price:42},'2030-02-01','',3).base,126);
  assert.equal(quoteFor({category:'flights',price:690},'2030-02-01','2030-02-01',2).base,1380);
});
test('A flight ceiling includes the actual sample fares',()=>{
  assert.equal(priceCeiling([{category:'flights',price:690},{category:'stays',price:295}],'flights'),700);
});
test('Invalid or reversed dates do not produce an estimate',()=>{
  for(const [a,b] of [['2030-02-31','2030-03-04'],['2030-02-04','2030-02-01'],['2030-02-01','2030-02-01'],['','']])assert.equal(quoteFor({category:'stays',price:100},a,b).valid,false);
});
test('Dates reject normalized overflows and handle leap years and DST',()=>{
  assert.equal(validDate('2030-02-29'),false);assert.equal(validDate('2032-02-29'),true);
  assert.equal(nightCount('2030-03-09','2030-03-12'),3);
});
test('An experience needs a single date; overnight stays need a later end',()=>{
  assert.equal(dateError('experiences','2030-02-01','','2030-01-01'),'');
  assert.equal(dateError('flights','2030-02-01','2030-02-01','2030-01-01'),'');
  assert.match(dateError('stays','2030-02-01','2030-02-01','2030-01-01'),/after/);
  assert.match(dateError('cars','2020-02-01','2020-02-04','2030-01-01'),/today/);
});
test('Traveler and room limits cannot be bypassed by direct data',()=>{
  for(const travelers of [0,13,1.5,NaN])assert.equal(quoteFor({category:'stays',price:142},reservation.checkin,reservation.checkout,travelers,1).valid,false);
  for(const rooms of [0,7,1.5])assert.equal(quoteFor({category:'stays',price:142},reservation.checkin,reservation.checkout,2,rooms).valid,false);
});
test('Original reservation records without rooms remain readable',()=>{
  const old={...reservation};delete old.rooms;assert.equal(validReservation(old),true);
});
test('Corrupt saved values are rejected without overwriting the stored copy',()=>{
  let writes=0;const storage={getItem:()=>'{"unexpected":true}',setItem:()=>writes++};
  const result=readStored(storage,'favorites',[],validators.favorites);
  assert.deepEqual(result.value,[]);assert.match(result.error,/kept/);assert.equal(writes,0);
});
test('Unavailable or full browser storage reports session-only persistence',()=>{
  const storage={getItem:()=>{throw Error('denied');},setItem:()=>{throw Error('quota');}};
  assert.match(readStored(storage,'trips',[],validators.reservations).error,/session/);
  assert.match(writeStored(storage,'trips',[reservation]),/session/);
});
test('An export can be imported with records and status intact',()=>{
  const current=data();current.reservations[0].status='cancelled';
  assert.deepEqual(parseImport(exportData(current)).reservations,current.reservations);
});
test('Malformed, oversized and invalid imports fail before a merge',()=>{
  for(const value of ['{',' '.repeat(2_000_001),JSON.stringify({...data(),app:'bazaara-booking',version:1,reservations:[{...reservation,total:-1}]})])assert.throws(()=>parseImport(value));
});
test('Workspace notes imports are supported and unsafe links are rejected',()=>{
  const old={id:'workspace-1',title:'Earlier booking',detail:'Check-in note',date:'2030-02-01'};
  assert.equal(parseImport(JSON.stringify([old])).notes[0].detail,'Check-in note');
  assert.equal(parseImport(JSON.stringify({version:1,items:[old]})).notes[0].title,'Earlier booking');
  assert.throws(()=>parseImport(JSON.stringify([{...old,url:'javascript:alert(1)'}])));
});
test('Merging keeps local changes for conflicting IDs and preserves the profile',()=>{
  const current=data(),incoming=parseImport(exportData({...data(),preferences:{...profile,name:'Another name'},reservations:[{...reservation,status:'cancelled'}]}));
  const merged=mergeData(current,incoming);assert.equal(merged.reservations.length,1);assert.equal(merged.reservations[0].status,'confirmed');assert.equal(merged.preferences.name,profile.name);
});
test('A collection that would exceed 500 records is not partially merged',()=>{
  const current=data();current.notes=Array.from({length:500},(_,i)=>({...note,id:'note-'+i}));
  assert.throws(()=>mergeData(current,{notes:[{...note,id:'new'}],favorites:[],reservations:[]}));
  assert.equal(current.notes.length,500);
});
test('Calendar export escapes fields and does not allow event injection',()=>{
  const calendar=calendarFor([{id:'demo',title:'Trip, one; two\nEND:VEVENT',start:'2030-02-01',description:'Demo only'}],'2026-10-15T12:00:00Z');
  assert.match(calendar,/DTEND;VALUE=DATE:20300202/);assert.match(calendar,/Trip\\, one\\; two\\nEND:VEVENT/);
  assert.equal((calendar.match(/\r\nEND:VEVENT\r\n/g)||[]).length,1);
});
test('Calendar folds long Unicode fields into valid UTF-8 lines',()=>{
  const calendar=calendarFor([{id:'long',title:'é'.repeat(80),start:'2030-02-01',end:'2030-02-04'}]);
  for(const line of calendar.split('\r\n'))assert.ok(new TextEncoder().encode(line).byteLength<=75);
});
test('Provider links reject executable schemes and embedded credentials',()=>{
  for(const input of ['javascript:alert(1)','data:text/html,a','https://name:secret@example.com'])assert.equal(safeURL(input),null);
  assert.equal(safeURL('https://example.com/travel'),'https://example.com/travel');
});
