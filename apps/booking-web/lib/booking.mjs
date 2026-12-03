export const CATEGORIES=['stays','flights','cars','experiences'];
export const STORAGE={favorites:'bz-booking-favorites-v1',reservations:'bz-booking-trips-v1',preferences:'bz-booking-profile-v1',notes:'bz-booking-notes-v1'};
export const DEFAULT_PROFILE={name:'Explorer',email:'',notifications:true};
const MAX_RECORDS=500;
const text=(v,max)=>typeof v==='string'&&v.length<=max;
const plain=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
export function validDate(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const time=Date.parse(value+'T00:00:00Z');
  return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===value;
}
export function dateOffset(days=0){
  const d=new Date();d.setDate(d.getDate()+days);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
export function nightCount(start,end){
  return validDate(start)&&validDate(end)?Math.max(0,Math.round((Date.parse(end+'T00:00:00Z')-Date.parse(start+'T00:00:00Z'))/86400000)):0;
}
export function dateError(category,start,end,today=dateOffset(0)){
  if(!CATEGORIES.includes(category)||!validDate(start)||start<today)return 'Choose a valid start date today or later.';
  if(category==='experiences')return '';
  if(!validDate(end))return 'Choose a valid end date.';
  if(category==='flights'&&end>=start)return '';
  if(end<=start)return 'Choose an end date after the start date.';
  if(nightCount(start,end)>366)return 'Choose a trip of 366 days or fewer.';
  return '';
}
export function quoteFor(item,start,end,travelers=2,rooms=1){
  const n=nightCount(start,end),roomCount=item.category==='stays'?rooms:1;
  const valid=CATEGORIES.includes(item.category)&&Number.isSafeInteger(item.price)&&item.price>0
    &&Number.isInteger(travelers)&&travelers>=1&&travelers<=12
    &&Number.isInteger(roomCount)&&roomCount>=1&&roomCount<=6
    &&(item.category==='experiences'?validDate(start):validDate(start)&&validDate(end)&&end>=start)
    &&(!['stays','cars'].includes(item.category)||n>=1&&n<=366);
  if(!valid)return {valid:false,n:0,rooms:roomCount,base:0,fees:0,total:0};
  const base=item.price*(item.category==='stays'?n*roomCount:item.category==='cars'?n:travelers);
  const fees=Math.round(base*0.08);
  return {valid:true,n,rooms:roomCount,base,fees,total:base+fees};
}
export function priceCeiling(items,category){return Math.max(500,Math.ceil(Math.max(0,...items.filter(i=>i.category===category).map(i=>i.price))/100)*100);}
export function validFavorites(value){return Array.isArray(value)&&value.length<=MAX_RECORDS&&value.every(x=>text(x,100))&&new Set(value).size===value.length;}
export function validProfile(value){return plain(value)&&text(value.name,120)&&value.name.trim().length>0&&text(value.email,254)&&(!value.email||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email))&&typeof value.notifications==='boolean';}
export function validReservation(v){
  return plain(v)&&text(v.id,100)&&v.id.length>0&&text(v.listingId,100)&&CATEGORIES.includes(v.category)
    &&text(v.name,120)&&text(v.email,254)&&validDate(v.checkin)&&validDate(v.checkout)&&v.checkout>=v.checkin
    &&Number.isInteger(v.guests)&&v.guests>=1&&v.guests<=12
    &&(v.rooms===undefined||Number.isInteger(v.rooms)&&v.rooms>=1&&v.rooms<=6)
    &&Number.isSafeInteger(v.total)&&v.total>=0&&v.total<100_000_000
    &&(!['stays','cars'].includes(v.category)||v.checkout>v.checkin)
    &&['confirmed','cancelled'].includes(v.status)&&text(v.bookedAt,50)&&Number.isFinite(Date.parse(v.bookedAt))
    &&(v.specialRequests===undefined||text(v.specialRequests,2000));
}
export function safeURL(value){
  try{const url=new URL(value);return ['https:','http:'].includes(url.protocol)&&!url.username&&!url.password?url.href:null;}catch{return null;}
}
export function connectedURL(key,location,configured={}){
  const custom=safeURL(configured?.[key]);if(custom)return custom;
  if(!['workspace','bazid'].includes(key))return '';
  const host=location.hostname.replace(/^\[|\]$/g,'');
  const local=['localhost','127.0.0.1','::1'].includes(host)||/^10\.\d+\.\d+\.\d+$/.test(host)||/^192\.168\.\d+\.\d+$/.test(host)||/^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(host);
  if(!local)return '';
  return `${location.protocol}//${host.includes(':')?'['+host+']':host}:${key==='bazid'?'3004/bazid/sign-in':'3021/'}`;
}
export function validNote(v){
  return plain(v)&&text(v.id,100)&&v.id.length>0&&text(v.title,160)&&v.title.trim().length>0
    &&text(v.destination,200)&&validDate(v.date)&&(!v.end||validDate(v.end)&&v.end>=v.date)
    &&text(v.detail,20000)&&text(v.reference,200)&&text(v.url,2048)&&(!v.url||!!safeURL(v.url))
    &&text(v.createdAt,50)&&Number.isFinite(Date.parse(v.createdAt));
}
const listValid=(value,check)=>Array.isArray(value)&&value.length<=MAX_RECORDS&&value.every(check)&&new Set(value.map(x=>x.id)).size===value.length;
export const validators={favorites:validFavorites,preferences:validProfile,reservations:v=>listValid(v,validReservation),notes:v=>listValid(v,validNote)};
export function readStored(storage,key,fallback,validate){
  try{
    const raw=storage.getItem(key);if(raw===null)return {value:fallback,error:''};
    const data=JSON.parse(raw);
    if(!validate(data))return {value:fallback,error:'Some saved Booking data could not be read. The stored copy has been kept.'};
    return {value:data,error:''};
  }catch{return {value:fallback,error:'Browser storage could not be read. Changes may last for this session only.'};}
}
export function writeStored(storage,key,value){
  try{storage.setItem(key,JSON.stringify(value));return '';}catch{return 'Browser storage is unavailable or full. This change lasts for this session only; export your data to keep it.';}
}
export function exportData(data){return JSON.stringify({app:'bazaara-booking',version:1,exportedAt:new Date().toISOString(),...data},null,2);}
export function parseImport(raw){
  if(typeof raw!=='string'||new TextEncoder().encode(raw).byteLength>2_000_000)throw Error('Choose a Booking JSON file smaller than 2 MB.');
  let data;try{data=JSON.parse(raw);}catch{throw Error('This file is not valid JSON. Your existing data has not changed.');}
  if(data?.app==='bazaara-booking'&&data.version===1){
    if(!Object.entries(validators).every(([key,check])=>check(data[key])))throw Error('This Booking export contains invalid records. Your existing data has not changed.');
    return {favorites:data.favorites,reservations:data.reservations,preferences:data.preferences,notes:data.notes};
  }
  // The original Workspace Booking organizer exports either a list or {version:1,items}.
  const legacy=Array.isArray(data)?data:data?.version===1&&Array.isArray(data.items)?data.items:null;
  if(!legacy||legacy.length>MAX_RECORDS)throw Error('Choose a Bazaara Booking export or a Workspace Booking notes export.');
  const notes=legacy.map((n,i)=>({id:typeof n?.id==='string'?n.id:`workspace-${i}`,title:n?.title,
    destination:typeof n?.destination==='string'?n.destination:'',date:n?.date,end:'',
    detail:typeof n?.detail==='string'?n.detail:typeof n?.notes==='string'?n.notes:'',reference:'',url:n?.url||'',createdAt:n?.createdAt||new Date().toISOString()}));
  if(!validators.notes(notes))throw Error('A Workspace note is missing a valid title or date, or contains an unsafe link. Your existing data has not changed.');
  return {notes,favorites:[],reservations:[]};
}
export function mergeData(current,incoming){
  const merge=(a,b)=>{const map=new Map(a.map(v=>[v.id,v]));for(const item of b)if(!map.has(item.id))map.set(item.id,item);if(map.size>MAX_RECORDS)throw Error('The merged collection would exceed 500 records.');return [...map.values()];};
  const favorites=[...new Set([...current.favorites,...incoming.favorites])];
  if(favorites.length>MAX_RECORDS)throw Error('The merged collection would exceed 500 saved ideas.');
  return {...current,favorites,reservations:merge(current.reservations,incoming.reservations),notes:merge(current.notes,incoming.notes)};
}
function icsText(v){return String(v).replace(/\\/g,'\\\\').replace(/[\r\n]+/g,'\\n').replace(/;/g,'\\;').replace(/,/g,'\\,');}
function foldLine(line){
  const encoder=new TextEncoder();let out='',part='',size=0;
  for(const char of line){const bytes=encoder.encode(char).length;if(size+bytes>73){out+=part+'\r\n ';part='';size=1;}part+=char;size+=bytes;}
  return out+part;
}
export function calendarFor(entries,stamp=new Date().toISOString()){
  const time=stamp.replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z');
  const rows=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Bazaara//Booking//EN','CALSCALE:GREGORIAN'];
  for(const e of entries){
    if(!validDate(e.start)||!text(e.id,100)||!text(e.title,160))throw Error('This trip cannot be exported to a calendar.');
    const end=validDate(e.end)&&e.end>e.start?e.end:new Date(Date.parse(e.start+'T00:00:00Z')+86400000).toISOString().slice(0,10);
    rows.push('BEGIN:VEVENT','UID:'+icsText(e.id)+'@booking.bazaara','DTSTAMP:'+time,'DTSTART;VALUE=DATE:'+e.start.replaceAll('-',''),'DTEND;VALUE=DATE:'+end.replaceAll('-',''),'SUMMARY:'+icsText(e.title),'DESCRIPTION:'+icsText(e.description||''),'LOCATION:'+icsText(e.location||''),'TRANSP:TRANSPARENT','END:VEVENT');
  }
  rows.push('END:VCALENDAR');return rows.map(foldLine).join('\r\n')+'\r\n';
}
