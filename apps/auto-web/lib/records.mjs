export const KINDS=['vehicle','journey','place','entry','contact','note','parking','conversation'];
export function decode(record) {
  const kind=record?.tags?.find(t=>t.startsWith('auto:'))?.slice(5);
  if(!KINDS.includes(kind))return null;
  try {const fields=JSON.parse(record.detail);if(!fields||Array.isArray(fields)||typeof fields!=='object'||Object.keys(fields).length>64||!Object.values(fields).every(v=>typeof v==='string'&&v.length<=10000))return null;validate(kind,fields);return {kind,fields};}catch{return null;}
}
export function validate(kind, fields) {
  if(!KINDS.includes(kind))throw Error('Unknown Auto record.');
  if(!fields.name?.trim())throw Error('Enter a name.');
  if(fields.name.length>300)throw Error('The name is too long.');
  if(kind==='journey'&&!fields.destination?.trim())throw Error('Enter a destination.');
  if(kind==='parking'&&!fields.address?.trim())throw Error('Enter a parking location.');
  for(const key of ['mileage','nextMileage','quantity','tank','battery','odometerStart','odometerEnd','routeDistance','routeDuration','repeatDays'])if(fields[key]&&(!/^\d+(\.\d{1,3})?$/.test(fields[key])||Number(fields[key])>1e12))throw Error('Enter a nonnegative number within the supported limit for '+key+'.');
  if(fields.budget&&(!/^\d+(\.\d{1,2})?$/.test(fields.budget)||Number(fields.budget)>1e9))throw Error('Enter a budget with at most two decimal places.');
  if(fields.currency&&!/^[A-Z]{3}$/.test(fields.currency))throw Error('Use a three-letter currency code.');
  for(const key of ['started','expires','ended'])if(fields[key]&&!Number.isFinite(Date.parse(fields[key])))throw Error('Enter a valid parking time.');
  if(fields.amount&&!/^\d+(\.\d{1,2})?$/.test(fields.amount))throw Error('Enter an amount with at most two decimal places.');
  if(fields.amount&&Number(fields.amount)>1e9)throw Error('Amount exceeds the supported limit.');
  for(const key of ['date','due','insuranceExpiry','registrationExpiry'])if(fields[key]){const d=new Date(fields[key]+'T00:00:00Z');if(!/^\d{4}-\d{2}-\d{2}$/.test(fields[key])||!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==fields[key])throw Error('Enter a valid date.');}
  if(fields.document){let u;try{u=new URL(fields.document);}catch{}if(!u||!['https:','http:'].includes(u.protocol)||u.username||u.password)throw Error('Enter a valid document URL.');}
  if(kind==='contact'&&fields.phone&&!/^[+0-9() .-]{3,80}$/.test(fields.phone))throw Error('Enter a valid phone number.');
  if(JSON.stringify(fields).length>19000)throw Error('This record is too large.');
  return fields;
}
export function coordinate(value){const parts=String(value).split(',').map(s=>s.trim());if(parts.length!==2||parts.some(s=>!s))return null;const [lat,lon]=parts.map(Number);return Number.isFinite(lat)&&Math.abs(lat)<=90&&Number.isFinite(lon)&&Math.abs(lon)<=180?{lat,lon}:null;}
export function totals(records){const sums={};for(const r of records){const d=decode(r);if(d?.kind!=='entry'||!d.fields.amount)continue;const currency=d.fields.currency||'NGN';const [whole,fraction='']=d.fields.amount.split('.');const n=Number(whole)*100+Number(fraction.padEnd(2,'0'));if(Number.isSafeInteger(n)&&n>=0)sums[currency]=(sums[currency]||0)+n;}return sums;}
export function normalizeRoutes(data){if(!Array.isArray(data?.routes))throw Error('No road routes were returned.');const routes=data.routes.filter(r=>r&&typeof r.id==='string'&&Number.isFinite(r.distanceMeters)&&r.distanceMeters>=0&&Number.isFinite(r.durationSeconds)&&r.durationSeconds>=0&&typeof r.provenance?.attribution==='string'&&r.geometry?.type==='LineString'&&Array.isArray(r.geometry.coordinates)&&r.geometry.coordinates.length>=2&&r.geometry.coordinates.length<=20000&&r.geometry.coordinates.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90)&&Array.isArray(r.maneuvers)&&r.maneuvers.length<=1000&&r.maneuvers.every(s=>typeof s.instruction==='string'&&s.instruction.length<=2000&&Number.isFinite(s.distanceMeters)&&s.distanceMeters>=0));if(!routes.length)throw Error('No valid road routes were returned.');return routes.slice(0,8);}
