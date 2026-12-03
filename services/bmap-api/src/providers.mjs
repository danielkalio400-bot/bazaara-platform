import { bad, coordinate, stableId } from './place-index.mjs';

function operatorUrl(value) {
  if (!value) return null;
  const url=new URL(value);const local=['localhost','127.0.0.1','[::1]','::1'].includes(url.hostname);
  if(url.username||url.password||!['https:','http:'].includes(url.protocol)||(url.protocol==='http:'&&!local))throw bad('Configured providers must use HTTPS or loopback HTTP.',503);
  return url.href.endsWith('/')?url.href:url.href+'/';
}
export async function boundedJson(response, max=2_000_000) {
  if(!response.ok)throw bad('Configured map provider is temporarily unavailable.',502);
  const length=Number(response.headers.get('content-length')||0);if(length>max)throw bad('Map provider response exceeds the allowed size.',502);
  if(!response.body)throw bad('Map provider returned an empty response.',502);
  const reader=response.body.getReader();const chunks=[];let size=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();throw bad('Map provider response exceeds the allowed size.',502);}chunks.push(value);}}
  finally{reader.releaseLock();}
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw bad('Map provider returned invalid JSON.',502);}
}
export function providerCapabilities(env=process.env) {
  let geocoding=false,routing=false;
  try{const base=operatorUrl(env.BMAP_GEOCODE_BASE_URL);geocoding=Boolean(base)&&(new URL(base).hostname!=='nominatim.openstreetmap.org'||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(env.BMAP_GEOCODE_CONTACT||'')));}catch{}
  try{routing=Boolean(operatorUrl(env.BMAP_VALHALLA_URL)&&env.BMAP_ROUTING_GRAPH_VERSION&&env.BMAP_ROUTING_ATTRIBUTION);}catch{}
  return {geocoding,routing,routeModes:routing?['drive','walk','cycle']:[],traffic:false,transit:false,satellite:false,offlineTiles:false,navigation:false};
}
export function createProviders({env=process.env,fetchImpl=fetch}={}) {
  let geocoderActive=false,lastGeocoderRequest=0;const cache=new Map();
  return {
    capabilities:()=>providerCapabilities(env),
    async geocode(query,{reverse=false,lat,lon}={}) {
      const base=operatorUrl(env.BMAP_GEOCODE_BASE_URL);if(!base)throw bad('Configure a self-hosted BMAP_GEOCODE_BASE_URL to enable address lookup.',503);
      const origin=new URL(base),isPublic=origin.hostname==='nominatim.openstreetmap.org';
      const contact=String(env.BMAP_GEOCODE_CONTACT||'').trim();
      if(isPublic&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact))throw bad('The public Nominatim endpoint requires an operator contact email. It is used only for explicit submits, never autocomplete.',503);
      const key=reverse?`reverse:${lat},${lon}`:'forward:'+query.toLocaleLowerCase('en');const hit=cache.get(key);if(hit&&hit.expires>Date.now())return {...hit.result,cached:true};
      if(isPublic&&(geocoderActive||Date.now()-lastGeocoderRequest<1200))throw bad('Please wait before another public geocoder request.',429);
      geocoderActive=true;lastGeocoderRequest=Date.now();
      try{
        const url=new URL(reverse?'reverse':'search',base);url.searchParams.set('format','jsonv2');url.searchParams.set('addressdetails','1');
        if(reverse){url.searchParams.set('lat',String(lat));url.searchParams.set('lon',String(lon));}else{url.searchParams.set('q',query);url.searchParams.set('limit','8');}
        const response=await fetchImpl(url,{headers:{accept:'application/json','user-agent':`Bazaara-BMap/v16${contact?' ('+contact+')':''}`},redirect:'error',signal:AbortSignal.timeout(9000)});
        const raw=await boundedJson(response,200_000);const rows=reverse?[raw]:raw;if(!Array.isArray(rows))throw bad('Geocoder returned an unexpected response.',502);
        const places=rows.slice(0,8).flatMap(row=>{
          if(!row||typeof row!=='object'||!['node','way','relation'].includes(row.osm_type)||!/^\d+$/.test(String(row.osm_id)))return [];
          let lat,lon;try{lat=coordinate(row.lat,90);lon=coordinate(row.lon,180);}catch{return [];}
          if(typeof row.display_name!=='string'||!row.display_name.trim())return [];
          const sourceId=`${row.osm_type}/${row.osm_id}`;let bbox=null;
          if(Array.isArray(row.boundingbox)&&row.boundingbox.length===4){const [south,north,west,east]=row.boundingbox.map(Number);if([south,north,west,east].every(Number.isFinite)&&south>=-90&&north<=90&&south<=north&&west>=-180&&east<=180&&west<=east)bbox=[west,south,east,north];}
          return [{id:stableId('openstreetmap',sourceId),source:'openstreetmap',sourceId,license:'ODbL-1.0',attribution:'© OpenStreetMap contributors',sourceUrl:`https://www.openstreetmap.org/${sourceId}`,
            name:String(row.name||row.display_name.split(',')[0]).slice(0,180),address:row.display_name.slice(0,500),category:String(row.type||row.category||'place').slice(0,80),lat,lon,bbox}];
        });
        const result={places,attribution:'© OpenStreetMap contributors',provider:isPublic?'OpenStreetMap Nominatim':'Configured Nominatim',cached:false};
        if(cache.size>=120)cache.delete(cache.keys().next().value);cache.set(key,{expires:Date.now()+7_200_000,result});return result;
      }finally{geocoderActive=false;}
    },
    async route(input,lookup) {
      const base=operatorUrl(env.BMAP_VALHALLA_URL);if(!base||!env.BMAP_ROUTING_GRAPH_VERSION||!env.BMAP_ROUTING_ATTRIBUTION)throw bad('Configure Valhalla, a routing graph version and data attribution to enable directions.',503);
      if(!input||typeof input!=='object'||Array.isArray(input))throw bad('A route request is required.');
      const modes={drive:'auto',walk:'pedestrian',cycle:'bicycle'};const mode=input.mode||'drive';if(!modes[mode])throw bad('Supported route modes are drive, walk and cycle. Transit is not connected.');
      const avoid=input.avoid||[];if(!Array.isArray(avoid)||avoid.length>3||avoid.some(v=>!['tolls','highways','ferries'].includes(v)))throw bad('Avoid options are tolls, highways and ferries.');
      const point=(value)=>{if(value?.place_id||value?.placeId){const place=lookup(value.place_id||value.placeId);if(!place)throw bad('Route place was not found.',404);return {lat:place.lat,lon:place.lon};}return {lat:coordinate(value?.lat,90),lon:coordinate(value?.lon??value?.lng,180)};};
      const locations=[point(input.origin),point(input.destination)];const options={use_tolls:avoid.includes('tolls')?0:0.5,use_highways:avoid.includes('highways')?0:1,use_ferry:avoid.includes('ferries')?0:0.5};
      const response=await fetchImpl(new URL('route',base),{method:'POST',headers:{'content-type':'application/json',accept:'application/json'},body:JSON.stringify({locations,costing:modes[mode],costing_options:{[modes[mode]]:options},units:'kilometers',alternates:input.alternatives===true?2:0,language:'en-US'}),redirect:'error',signal:AbortSignal.timeout(12000)});
      const data=await boundedJson(response);const trips=[data.trip,...(Array.isArray(data.alternates)?data.alternates.map(a=>a.trip):[])].filter(Boolean).slice(0,3);
      if(!trips.length)throw bad('The routing provider returned no route.',502);
      const routes=trips.map((trip,index)=>normalizeTrip(trip,{mode,index,graphVersion:String(env.BMAP_ROUTING_GRAPH_VERSION),attribution:String(env.BMAP_ROUTING_ATTRIBUTION)}));
      return {routes,provider:'Configured Valhalla',traffic:false,calculatedAt:new Date().toISOString()};
    },
  };
}
export function decodePolyline(value) {
  if(typeof value!=='string'||value.length>500000)throw bad('Invalid routing geometry.',502);
  let at=0,lat=0,lon=0;const coords=[];
  const next=()=>{let result=0,shift=0,byte;do{if(at>=value.length||shift>30)throw bad('Invalid routing geometry.',502);byte=value.charCodeAt(at++)-63;if(byte<0||byte>63)throw bad('Invalid routing geometry.',502);result|=(byte&31)<<shift;shift+=5;}while(byte>=32);return result&1?~(result>>>1):result>>>1;};
  while(at<value.length){lat+=next();lon+=next();const point=[lon/1e6,lat/1e6];if(Math.abs(point[0])>180||Math.abs(point[1])>90)throw bad('Routing geometry outside valid coordinates.',502);coords.push(point);if(coords.length>50000)throw bad('Routing geometry is too large.',502);}
  if(coords.length<2)throw bad('Routing geometry is empty.',502);return coords;
}
function normalizeTrip(trip,{mode,index,graphVersion,attribution}) {
  if(!Array.isArray(trip.legs)||trip.legs.length<1||trip.legs.length>8)throw bad('Invalid routing legs.',502);
  const coordinates=[],maneuvers=[];let distance=0,duration=0;
  for(const leg of trip.legs){const points=decodePolyline(leg.shape);const offset=coordinates.length;coordinates.push(...points);
    if(coordinates.length>50000)throw bad('Routing geometry is too large.',502);
    const length=Number(leg.summary?.length),time=Number(leg.summary?.time);if(!Number.isFinite(length)||length<0||!Number.isFinite(time)||time<0)throw bad('Invalid route distance or time.',502);distance+=length*1000;duration+=time;
    if(!Array.isArray(leg.maneuvers)||leg.maneuvers.length>1000)throw bad('Invalid routing instructions.',502);
    for(const row of leg.maneuvers){const start=Number(row.begin_shape_index),end=Number(row.end_shape_index),metres=Number(row.length)*1000,seconds=Number(row.time);
      if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<start||end>=points.length||!Number.isFinite(metres)||metres<0||!Number.isFinite(seconds)||seconds<0||typeof row.instruction!=='string'||row.instruction.length>1000)throw bad('Invalid routing maneuver.',502);
      maneuvers.push({instruction:row.instruction,distanceMeters:Math.round(metres),durationSeconds:Math.round(seconds),beginShapeIndex:offset+start,endShapeIndex:offset+end,type:Number.isInteger(row.type)?row.type:null});
      if(maneuvers.length>2000)throw bad('Routing instructions are too large.',502);
    }
  }
  return {id:'route_'+index,mode,distanceMeters:Math.round(distance),durationSeconds:Math.round(duration),geometry:{type:'LineString',coordinates},maneuvers,provenance:{provider:'Valhalla',graphVersion,attribution,liveTraffic:false},navigationAvailable:false};
}
