import {journeyPoints} from '../../../packages/internet-ui/src/weather-handoff.mjs';
import {extraRequest} from './services.mjs';
import {weatherRequest} from './provider.mjs';
export async function journeyForecast(raw,env=process.env,fetcher=fetch){
 const points=journeyPoints(raw),now=Date.now();if(points.some(p=>Date.parse(p.at)<now-3*3600000||Date.parse(p.at)>now+16*86400000))throw Object.assign(Error('Route times must be within the available forecast horizon.'),{status:400});
 const rows=await Promise.all(points.map(async p=>{let warnings={warningsStatus:env.WEATHER_OPENWEATHER_KEY?'unavailable':'not-configured',alerts:[]};if(env.WEATHER_OPENWEATHER_KEY){try{const out=await extraRequest('warnings',new URLSearchParams({lat:String(p.lat),lon:String(p.lon)}),env,fetcher);warnings={warningsStatus:'available',alerts:out.data.alerts.filter(a=>a.start<=Date.parse(p.at)&&a.end>=Date.parse(p.at)).slice(0,10),warningsCheckedAt:out.retrievedAt};}catch{}}try{const result=await weatherRequest('forecast',new URLSearchParams({lat:String(p.lat),lon:String(p.lon)}),env,fetcher),wx=result.data;
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:wx.timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(p.at)),part=k=>parts.find(p=>p.type===k).value,local=part('year')+'-'+part('month')+'-'+part('day')+'T'+part('hour')+':'+part('minute');
 const desired=Date.parse(local+'Z');let index=-1,distance=Infinity;for(let i=0;i<wx.hourly.time.length;i++){const delta=Math.abs(Date.parse(wx.hourly.time[i]+'Z')-desired);if(delta<distance){distance=delta;index=i;}}
 if(index<0||distance>3600000)return {...p,...warnings,available:false,error:'The estimated arrival falls outside this location’s forecast hours.'};
 return {...p,...warnings,available:true,localTime:wx.hourly.time[index],timezone:wx.timezone,temperature:wx.hourly.temperature_2m[index],rainChance:wx.hourly.precipitation_probability[index],wind:wx.hourly.wind_speed_10m[index],humidity:wx.hourly.relative_humidity_2m?.[index]??null,visibility:wx.hourly.visibility?.[index]??null,code:wx.hourly.weather_code[index],retrievedAt:result.retrievedAt,source:result.source};
 }catch{return {...p,...warnings,available:false,error:'This checkpoint’s provider data is unavailable.'};}}));
 return {points:rows,notice:'Forecasts at five or fewer sampled checkpoints, using estimated travel times. This is not continuous road monitoring or a route safety assessment.'};
}
