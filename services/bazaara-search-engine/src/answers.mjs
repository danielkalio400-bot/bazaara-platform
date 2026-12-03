import { normalizeQuery } from './util.mjs';

export function calculate(expression) {
  const source=String(expression).trim().replace(/×/g,'*').replace(/÷/g,'/');
  if (!source || source.length>180 || !/^[\d\s.e+\-*/()%^]+$/i.test(source)) return null;
  const tokens=source.match(/(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|[+\-*/()%^]/gi)||[];
  if (tokens.length>80) return null;
  let i=0,depth=0;
  function primary() {
    if (++depth>25) throw new Error('Expression too deep');
    let value;
    if(tokens[i]==='('){i++;value=sum();if(tokens[i++]!==')')throw new Error('Unclosed parenthesis');}
    else {value=Number(tokens[i++]);if(!Number.isFinite(value))throw new Error('Expected number');}
    if(tokens[i]==='%'){i++;value/=100;}
    depth--;return value;
  }
  function power(){let value=primary();if(tokens[i]==='^'){i++;const exponent=unary();if(Math.abs(exponent)>1000)throw new Error('Exponent too large');value=value**exponent;}return value;}
  function unary(){if(tokens[i]==='+'){i++;return unary();}if(tokens[i]==='-'){i++;return -unary();}return power();}
  function product(){let value=unary();while(['*','/'].includes(tokens[i])){const op=tokens[i++],right=unary();if(op==='/'&&right===0)throw new Error('Division by zero');value=op==='*'?value*right:value/right;}return value;}
  function sum(){let value=product();while(['+','-'].includes(tokens[i])){const op=tokens[i++],right=product();value=op==='+'?value+right:value-right;}return value;}
  try {const value=sum();if(i!==tokens.length||!Number.isFinite(value))return null;return value;} catch{return null;}
}

const UNITS = [
  {dimension:'length',factor:1,names:['m','meter','meters','metre','metres']},
  {dimension:'length',factor:1000,names:['km','kilometer','kilometers','kilometre','kilometres']},
  {dimension:'length',factor:.01,names:['cm','centimeter','centimeters']},
  {dimension:'length',factor:.001,names:['mm','millimeter','millimeters']},
  {dimension:'length',factor:1609.344,names:['mi','mile','miles']},
  {dimension:'length',factor:.3048,names:['ft','foot','feet']},
  {dimension:'length',factor:.0254,names:['in','inch','inches']},
  {dimension:'mass',factor:1,names:['kg','kilogram','kilograms']},
  {dimension:'mass',factor:.001,names:['g','gram','grams']},
  {dimension:'mass',factor:.45359237,names:['lb','lbs','pound','pounds']},
  {dimension:'volume',factor:1,names:['l','liter','liters','litre','litres']},
  {dimension:'volume',factor:.001,names:['ml','milliliter','milliliters']},
  {dimension:'time',factor:1,names:['s','second','seconds']},
  {dimension:'time',factor:60,names:['min','minute','minutes']},
  {dimension:'time',factor:3600,names:['h','hr','hour','hours']},
  {dimension:'time',factor:86400,names:['day','days']},
  {dimension:'temperature',unit:'c',names:['c','°c','celsius']},
  {dimension:'temperature',unit:'f',names:['f','°f','fahrenheit']},
  {dimension:'temperature',unit:'k',names:['k','kelvin']},
];
const unitMap=new Map(UNITS.flatMap(unit=>unit.names.map(name=>[name,unit])));
export function convertUnits(query) {
  const match=normalizeQuery(query).match(/^(-?\d+(?:\.\d+)?)\s*([a-z°]+)\s+(?:in|to)\s+([a-z°]+)$/);
  if(!match)return null;
  const a=unitMap.get(match[2]),b=unitMap.get(match[3]),amount=Number(match[1]);
  if(!a||!b||a.dimension!==b.dimension)return null;
  let value;
  if(a.dimension==='temperature'){
    const kelvin=a.unit==='c'?amount+273.15:a.unit==='f'?(amount-32)*5/9+273.15:amount;
    if(kelvin<0)return null;
    value=b.unit==='c'?kelvin-273.15:b.unit==='f'?(kelvin-273.15)*9/5+32:kelvin;
  } else value=amount*a.factor/b.factor;
  return {value:Number(value.toPrecision(12)),from:match[2],to:match[3],amount,dimension:a.dimension};
}

const ZONES={'lagos':'Africa/Lagos','abuja':'Africa/Lagos','nigeria':'Africa/Lagos','port harcourt':'Africa/Lagos','tokyo':'Asia/Tokyo','london':'Europe/London','new york':'America/New_York','los angeles':'America/Los_Angeles','paris':'Europe/Paris','dubai':'Asia/Dubai','nairobi':'Africa/Nairobi','accra':'Africa/Accra','utc':'UTC'};
export function timeAnswer(query,now=new Date()) {
  const match=normalizeQuery(query).match(/^(?:time|current time)\s+(?:in|at)\s+(.+)$/);if(!match)return null;
  const requested=match[1],zone=ZONES[requested]||Intl.supportedValuesOf('timeZone').find(x=>x.toLowerCase()===requested);
  if(!zone)return null;
  return {zone,place:requested,value:new Intl.DateTimeFormat('en',{timeZone:zone,hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(now),date:new Intl.DateTimeFormat('en',{timeZone:zone,dateStyle:'full'}).format(now)};
}

export function quickAnswer(query,now=new Date()) {
  const expression=normalizeQuery(query).replace(/^(?:calculate|calculator)\s+/,'');
  const number=calculate(expression),retrievedAt=now.toISOString();
  if(number!==null)return {type:'calculator',title:expression,value:String(Number(number.toPrecision(12))),detail:'Calculated using arithmetic precedence.',source:'bazaara_calculation',retrievedAt};
  const unit=convertUnits(query);if(unit)return {type:'unit',title:`${unit.amount} ${unit.from} in ${unit.to}`,value:`${unit.value} ${unit.to}`,detail:`${unit.dimension} conversion using defined SI factors.`,source:'bazaara_calculation',retrievedAt};
  const time=timeAnswer(query,now);if(time)return {type:'time',title:`Time in ${time.place}`,value:time.value,detail:`${time.date} · ${time.zone}`,source:'iana_time_zone',retrievedAt};
  return null;
}
