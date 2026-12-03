/* Public itinerary context only: never send account IDs, reservation IDs or notes. */
export function journeyPoints(raw){
 if(!Array.isArray(raw)||raw.length<2||raw.length>5)throw Error('Choose two to five route checkpoints.');
 let prior=0;return raw.map((p,i)=>{const at=Date.parse(p?.at);if(!p||!Number.isFinite(p.lat)||Math.abs(p.lat)>90||!Number.isFinite(p.lon)||Math.abs(p.lon)>180||typeof p.at!=='string'||p.at.length>30||!p.at.endsWith('Z')||!Number.isFinite(at)||i&&at<prior)throw Error('Invalid route checkpoint.');prior=at;return {name:typeof p.name==='string'?p.name.replace(/[\x00-\x1f]/g,'').slice(0,80)||'Checkpoint '+(i+1):'Checkpoint '+(i+1),lat:p.lat,lon:p.lon,at:new Date(at).toISOString()};});
}
function km(a,b){const rad=Math.PI/180,dlat=(b[1]-a[1])*rad,dlon=(b[0]-a[0])*rad,x=Math.sin(dlat/2)**2+Math.cos(a[1]*rad)*Math.cos(b[1]*rad)*Math.sin(dlon/2)**2;return 12742*Math.atan2(Math.sqrt(x),Math.sqrt(Math.max(0,1-x)));}
export function sampleRoute(route,departure=Date.now()){
 const c=route?.geometry?.coordinates,d=route?.durationSeconds;if(!Array.isArray(c)||c.length<2||c.length>100000||!Number.isFinite(d)||d<=0||d>7*86400||!Number.isFinite(departure))throw Error('A timed road route is required.');
 if(c.some(p=>!Array.isArray(p)||p.length<2||!Number.isFinite(p[0])||Math.abs(p[0])>180||!Number.isFinite(p[1])||Math.abs(p[1])>90))throw Error('Invalid road geometry.');
 const lengths=[0];for(let i=1;i<c.length;i++)lengths.push(lengths[i-1]+km(c[i-1],c[i]));const total=lengths.at(-1);if(!total)throw Error('The route has no distance.');
 return journeyPoints(Array.from({length:5},(_,i)=>{const ratio=i/4,target=total*ratio;let ix=lengths.findIndex(n=>n>=target);if(ix<0)ix=c.length-1;return {name:i===0?'Departure':i===4?'Destination':'Along route '+i,lat:c[ix][1],lon:c[ix][0],at:new Date(departure+d*ratio*1000).toISOString()};}));
}
export function routeWeatherURL(origin,route,departure){const u=new URL(origin);u.searchParams.set('route',JSON.stringify(sampleRoute(route,departure)));u.hash='today';return u.href;}
export function tripWeatherURL(origin,city,country,date){const u=new URL(origin);u.searchParams.set('q',[city,country].filter(v=>typeof v==='string'&&v.trim()).join(', ').slice(0,160));if(/^\d{4}-\d{2}-\d{2}$/.test(date||''))u.searchParams.set('date',date);return u.href;}
