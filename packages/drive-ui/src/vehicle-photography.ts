/** Representative catalogue artwork. Registered model/colour labels remain authoritative. */
export type VehicleAppearance={make?:string;model?:string;color?:string;year?:number|null;capacity?:number;rideClass?:string};
export type VehicleBody='HATCHBACK'|'SEDAN'|'SUV'|'MPV';
export type VehiclePaint='grey'|'silver'|'white'|'black'|'blue'|'red'|'green'|'gold'|'yellow'|'orange'|'brown'|'purple';
const PAINTS:Record<VehiclePaint,{hex:string;group:'neutral'|'classic'|'vivid';column:number}>={
 grey:{hex:'#778390',group:'neutral',column:0},silver:{hex:'#b9c3cf',group:'neutral',column:1},white:{hex:'#f4f6f8',group:'neutral',column:2},black:{hex:'#202835',group:'neutral',column:3},
 blue:{hex:'#235dab',group:'classic',column:0},red:{hex:'#b42c3c',group:'classic',column:1},green:{hex:'#33725f',group:'classic',column:2},gold:{hex:'#baa06a',group:'classic',column:3},
 yellow:{hex:'#dfbd45',group:'vivid',column:0},orange:{hex:'#d16c3c',group:'vivid',column:1},brown:{hex:'#725345',group:'vivid',column:2},purple:{hex:'#705887',group:'vivid',column:3}
};
const ALIASES:Record<string,VehiclePaint>={gray:'grey',charcoal:'grey','dark grey':'grey','dark gray':'grey',pearl:'white','pearl white':'white',ivory:'white','off white':'white','dark blue':'blue',navy:'blue','navy blue':'blue',wine:'red',burgundy:'red','dark red':'red','dark green':'green','forest green':'green',beige:'gold',champagne:'gold','rose gold':'gold',bronze:'brown'};
const rawText=(value:unknown)=>typeof value==='string'?value.slice(0,160).trim().toLowerCase():'';
const rgb=(hex:string)=>[1,3,5].map(offset=>parseInt(hex.slice(offset,offset+2),16));
function nearestPaint(hex:string):VehiclePaint {
 const input=rgb(hex);let best:VehiclePaint='grey',distance=Infinity;
 for(const paint of Object.keys(PAINTS) as VehiclePaint[]){const sample=rgb(PAINTS[paint].hex),difference=input.reduce((sum,channel,i)=>sum+(channel-(sample[i]??0))**2,0);if(difference<distance){distance=difference;best=paint;}}
 return best;
}
function paintFor(value:unknown,fallback:VehiclePaint):{paint:VehiclePaint;color:string} {
 const raw=rawText(value).replace(/\b(?:metallic|pearlescent)\b/g,'').replace(/\s+/g,' ').trim();
 if(/^#[0-9a-f]{6}$/.test(raw))return{paint:nearestPaint(raw),color:raw};
 const paint=Object.prototype.hasOwnProperty.call(PAINTS,raw)?raw as VehiclePaint:Object.prototype.hasOwnProperty.call(ALIASES,raw)?ALIASES[raw]??fallback:fallback;
 return{paint,color:PAINTS[paint].hex};
}
export function vehicleAppearance(vehicle?:VehicleAppearance|null,kind='GO') {
 const model=rawText(vehicle?.model),make=rawText(vehicle?.make),rawCategory=rawText(vehicle?.rideClass||kind).toUpperCase(),category=rawCategory==='TRAVELLERS'?'XL':rawCategory;
 const van=/sienna|odyssey|hiace|serena|sharan|viano|vito|caravan|carnival|alphard|multivan|transit/.test(model);
 const suv=/rav.?4|highlander|prado|land.?cruiser|lexus.*rx|\brx\b|\bnx\b|\blx\b|cr.?v|hr.?v|pilot|escape|explorer|\bedge\b|sorento|sportage|tucson|santa.?fe|qashqai|x.?trail|rogue|pathfinder|patrol|\bx[1-7]\b|\bg[ll]?c\b|\bgle\b|\bgls\b|model.?[xy]|cx.?[3-9]|outlander|forester|wrangler|cherokee|cayenne|macan/.test(make+' '+model);
 const hatch=/golf|polo|yaris|\bfit\b|jazz|vitz|march|micra|swift|picanto|\bi10\b|\bi20\b|hatch/.test(model);
 const body:VehicleBody=van?'MPV':suv?'SUV':hatch?'HATCHBACK':!model&&category==='XL'?'MPV':'SEDAN';
 const executive=body==='SEDAN'&&(/camry|accord|avalon|e.?class|s.?class|[357].?series|\ba[468]\b|\bes\b|\bls\b|model.?s/.test(model)||!model&&['COMFORT','PREMIUM'].includes(category));
 const fallback:VehiclePaint=vehicle?'grey':category==='PREMIUM'?'black':category==='XL'?'white':category==='COMFORT'?'silver':'grey';
 const {paint,color}=paintFor(vehicle?.color,fallback);
 return{body,color,paint,executive,length:body==='MPV'?5.1:body==='SUV'?4.75:executive?4.9:body==='HATCHBACK'?3.95:4.6,width:body==='MPV'||body==='SUV'?1.9:1.8,height:body==='MPV'?1.85:body==='SUV'?1.72:1.45};
}
export function vehicleSprite(vehicle?:VehicleAppearance|null,kind='GO',view:'side'|'top'='side') {
 const mode=view==='top'?'top':'side',appearance=vehicleAppearance(vehicle,kind),paint=PAINTS[appearance.paint];
 const row=appearance.body==='HATCHBACK'?0:appearance.body==='SUV'?3:appearance.body==='MPV'?4:appearance.executive?2:1;
 // These rectangles select transparent atlas cells; the original images stay unmodified.
 const x=paint.column*256+(mode==='top'?36:0),y=mode==='top'?row*307.2:([90,380,678,970,1280][row]??380);
 const width=mode==='top'?184:256,height=mode==='top'?307.2:180;
 return{...appearance,row,column:paint.column,source:'/drive-vehicles/v1/'+mode+'-'+paint.group+'.png',viewBox:[x,y,width,height].join(' '),atlasWidth:1024,atlasHeight:1536};
}
/** Local raster artwork, facing north before the map applies the driver's heading. */
export function vehicleMarkerSvg(vehicle?:VehicleAppearance|null,kind='GO') {
 const sprite=vehicleSprite(vehicle,kind,'top');
 return `<svg xmlns="http://www.w3.org/2000/svg" class="d-vehicle-photo-marker" viewBox="${sprite.viewBox}" preserveAspectRatio="xMidYMid meet" overflow="hidden" aria-hidden="true"><image href="${sprite.source}" x="0" y="0" width="${sprite.atlasWidth}" height="${sprite.atlasHeight}"/></svg>`;
}
