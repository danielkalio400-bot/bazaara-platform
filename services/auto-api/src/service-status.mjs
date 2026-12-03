import { fetchService } from '../../../packages/internet-ui/src/service-fetch.mjs';
async function read(response) {
  if (!response.ok) throw Error('Unavailable');
  let size=0; const chunks=[];
  for await (const chunk of response.body) {size+=chunk.length;if(size>50000)throw Error('Oversized');chunks.push(chunk);}
  return JSON.parse(Buffer.concat(chunks).toString());
}
export async function serviceStatus(env, fetcher=fetch, clock=Date.now) {
  const specs=[['booking',env.BOOKING_API_ORIGIN||'http://127.0.0.1:4072','/health'],['weather',env.WEATHER_APP_ORIGIN||'http://localhost:3079','/api/weather/status'],['maps',env.BMAP_API_ORIGIN||'http://127.0.0.1:4038','/v1/capabilities']];
  const services=Object.fromEntries(await Promise.all(specs.map(async([id,base,route])=>{
    try {
      const response=await fetchService(base,route,{headers:{accept:'application/json'},cache:'no-store',signal:AbortSignal.timeout(3500)},fetcher),data=await read(response);
      const valid=id==='booking'?data.ok===true:id==='weather'?typeof data.version==='string':data.ok===true&&data.service==='bmap-api'&&typeof data.routing==='boolean';
      if(!valid)throw Error('Invalid capability response');
      const capabilities=id==='weather'?{issuedWarnings:data.warnings===true,radar:data.radar===true}:id==='maps'?{routing:data.routing===true,geocoding:data.geocoding===true,placeIndex:Number(data.publicPlaces)>0,traffic:data.traffic===true}:{};
      const needsProvider=id==='maps'&&!data.routing;
      return [id,{available:true,state:needsProvider?'provider-required':'ready',version:String(data.version||data.release||'').slice(0,30),capabilities,
        detail:id==='booking'?'Booking API is reachable. Live supplier inventory still depends on configured providers.':id==='weather'?'Weather is reachable. Forecast coverage is checked when requested.':needsProvider?'BMap is running. Configure a geocoder or place index for address search and a Valhalla road graph for directions.':'BMap is reachable with routing enabled.'}];
    }catch{return [id,{available:false,state:'unavailable',capabilities:{},detail:'This service could not be reached or verified. Start the connected apps, then check services again.'}];}
  })));
  return {checkedAt:new Date(clock()).toISOString(),recoveryCommand:'npm run start:auto:connected',services};
}
