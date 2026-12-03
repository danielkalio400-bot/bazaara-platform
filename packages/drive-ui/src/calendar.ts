export type CalendarEvent={id:string;title:string;location:string;startsAt:string};
const unescape=(value:string)=>value.replace(/\\[nN]/g,' ').replace(/\\([,;\\])/g,'$1').trim();
function timestamp(raw:string,zone?:string){
 const m=/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(raw);if(!m)return null;
 const [year,month,day,hour,minute,second]=[Number(m[1]),Number(m[2]),Number(m[3]),m[4]===undefined?9:Number(m[4]),Number(m[5]??0),Number(m[6]??0)];
 const utc=Date.UTC(year!,month!-1,day,hour,minute,second),test=new Date(utc);
 if(year!<1970||test.getUTCFullYear()!==year||test.getUTCMonth()!==month!-1||test.getUTCDate()!==day||hour!>23||minute!>59||second!>59)return null;
 if(m[7])return new Date(utc);
 if(!zone)return new Date(year!,month!-1,day,hour,minute,second);
 try{
  const fmt=new Intl.DateTimeFormat('en-US',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  let value=utc;
  for(let i=0;i<3;i++){const p=Object.fromEntries(fmt.formatToParts(new Date(value)).filter(x=>x.type!=='literal').map(x=>[x.type,Number(x.value)]));const shown=Date.UTC(p.year!,p.month!-1,p.day!,p.hour!,p.minute!,p.second!);value+=utc-shown;}
  const final=Object.fromEntries(fmt.formatToParts(new Date(value)).filter(x=>x.type!=='literal').map(x=>[x.type,Number(x.value)]));
  if(Date.UTC(final.year!,final.month!-1,final.day!,final.hour!,final.minute!,final.second!)!==utc)return null;
  return new Date(value);
 }catch{return null;}
}
// Import only explicitly dated VEVENTs. Calendar bytes stay in memory; only an
// address chosen by the user is sent to the existing place-search service.
export function parseCalendar(text:string,now=new Date()):CalendarEvent[]{
 if(text.length>1_000_000)throw Error('Choose a calendar file smaller than 1 MB.');
 const unfolded=text.replace(/^\uFEFF/,'').replace(/\r?\n[ \t]/g,'');
 if(!/^BEGIN:VCALENDAR\s*$/mi.test(unfolded))throw Error('Choose a valid .ics calendar file.');
 const events:CalendarEvent[]=[],seen=new Set<string>();let item:Record<string,string>|null=null,zone:string|undefined,cancelled=false;
 for(const raw of unfolded.split(/\r?\n/)){
  const line=raw.trimEnd();
  if(line==='BEGIN:VEVENT'){item={};zone=undefined;cancelled=false;continue;}
  if(line==='END:VEVENT'){
   if(item&&!cancelled&&item.LOCATION&&item.DTSTART){const date=timestamp(item.DTSTART,zone),id=item.UID||[item.DTSTART,item.LOCATION].join(':');if(date&&date.getTime()>=now.getTime()&&!seen.has(id)){seen.add(id);events.push({id,title:unescape(item.SUMMARY||'Calendar event').slice(0,160),location:unescape(item.LOCATION).slice(0,240),startsAt:date.toISOString()});}}
   item=null;continue;
  }
  if(!item)continue;
  const colon=line.indexOf(':');if(colon<1)continue;const left=line.slice(0,colon),key=left.split(';')[0]!.toUpperCase(),value=line.slice(colon+1);
  if(key==='DTSTART'){item.DTSTART=value;zone=/(?:^|;)TZID="?([^;"]+)"?/.exec(left)?.[1];}
  else if(['SUMMARY','LOCATION','UID'].includes(key))item[key]=value;
  else if(key==='STATUS'&&value==='CANCELLED')cancelled=true;
 }
 return events.sort((a,b)=>a.startsAt.localeCompare(b.startsAt)).slice(0,100);
}
