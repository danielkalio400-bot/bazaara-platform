import { SearchError, cleanText, safeExternalUrl } from './search.mjs';
import { emptyVertical } from './owned.mjs';
import { readJsonResponse } from './transport.mjs';

function bmapOrigin(value = process.env.BMAP_API_ORIGIN) {
  if (!value?.trim()) return null;
  try {
    const target = new URL(value);
    if (!['http:','https:'].includes(target.protocol) || target.username || target.password || target.search || target.hash || !['','/'].includes(target.pathname)) throw new Error();
    return target.origin;
  } catch { throw new SearchError('PLACES_CONFIGURATION', 'The BMap service origin is invalid.', 503); }
}
function placeConnection(options = {}) {
  // An explicit test/operator bridge origin selects legacy mode. Otherwise the
  // separately configured native API wins; never discover services by probing ports.
  const publicOrigin = options.publicOrigin !== undefined ? options.publicOrigin : options.origin !== undefined ? '' : process.env.BMAP_PUBLIC_API_ORIGIN;
  const native = bmapOrigin(publicOrigin || '');
  if (native) return { origin: native, mode: 'owned-public-places', native: true };
  const bridge = bmapOrigin(options.origin);
  return { origin: bridge, mode: 'named-place-geocoding', native: false };
}
async function geocodeRequest(params, options = {}) {
  const { fetchImpl = globalThis.fetch, timeoutMs = 11_000 } = options;
  const connection = placeConnection(options);
  if (!connection.origin) throw new SearchError('PLACES_NOT_CONFIGURED', 'A public BMap source has not been connected.', 503);
  const status = params.status === '1';
  const target = new URL(connection.native ? status ? '/v1/capabilities' : '/v1/search' : '/api/geocode', connection.origin);
  if (connection.native) { if (!status) { target.searchParams.set('q', params.q); target.searchParams.set('limit', '8'); } }
  else for (const [key,value] of Object.entries(params)) target.searchParams.set(key,String(value));
  let response;
  try { response = await fetchImpl(target,{method:'GET',headers:{Accept:'application/json'},signal:AbortSignal.timeout(timeoutMs),redirect:'error'}); }
  catch(error) { throw new SearchError(['TimeoutError','AbortError'].includes(error?.name) ? 'PLACES_TIMEOUT' : 'PLACES_UNAVAILABLE','BMap place lookup is temporarily unavailable.',503); }
  if (!response.ok) throw new SearchError(response.status===429?'PLACES_RATE_LIMIT':response.status===503?'PLACES_NOT_CONFIGURED':'PLACES_UNAVAILABLE',response.status===429?'Please wait a moment before searching places again.':response.status===503?'The connected BMap geocoder is not configured yet.':'BMap could not complete this place lookup.',response.status===429?429:503);
  const body=await readJsonResponse(response,{maxBytes:150_000,code:'PLACES_INVALID_RESPONSE',message:'BMap returned an invalid place response.'});
  if(!body||typeof body!=='object'||Array.isArray(body))throw new SearchError('PLACES_INVALID_RESPONSE','BMap returned an invalid place response.',502);
  return body;
}
export async function placesStatus(options={}) {
  let connection; try { connection=placeConnection(options); } catch { return {configured:true,available:false,code:'PLACES_CONFIGURATION',mode:'named-place-geocoding',nearby:false,routing:false}; }
  if(!connection.origin)return {configured:false,available:false,mode:'named-place-geocoding',nearby:false,routing:false};
  try {
    const raw=await geocodeRequest({status:'1'},{...options,timeoutMs:1800});
    const publicPlaces=Number.isSafeInteger(raw.publicPlaces)&&raw.publicPlaces>=0?raw.publicPlaces:null;
    if(connection.native){
      if(raw.service!=='bmap-api'||!['bmap-v16','bmap-unified-2026'].includes(raw.release)||raw.ok!==true||raw.places!==true||publicPlaces===null)throw new SearchError('PLACES_INVALID_RESPONSE','The connected public BMap API returned an invalid capability response.',502);
      return {configured:true,available:true,provider:'BMap public place index',mode:connection.mode,publicPlaces,coverage:{publicPlaces,globalPlaceCoverage:false},geocoding:false,routing:false,nearby:false,querySentToExternalGeocoder:false};
    }
    return {configured:true,available:raw.configured===true||raw.geocoding===true||publicPlaces>0,provider:cleanText(raw.provider,100)||'BMap public place index',mode:publicPlaces>0?'owned-places-and-optional-geocoding':'named-place-geocoding',publicPlaces,geocoding:raw.geocoding===true,routing:raw.routing===true,nearby:raw.places===true};
  }catch(error){return {configured:true,available:false,code:error instanceof SearchError?error.code:'PLACES_UNAVAILABLE',mode:'named-place-geocoding',nearby:false,routing:false};}
}
export async function searchPlaces(params,options={}) {
  const connection=placeConnection(options);
  if(!connection.origin)return {...emptyVertical(params),reason:'Connect the public BMap API for owned places, or a configured BMap web geocoder for explicit address lookup.',sourceStatus:{places:{configured:false,available:false},fallbackUsed:false}};
  if(/\b(?:near me|nearby|closest|nearest|my location)\b/iu.test(params.q))return {...emptyVertical(params),reason:'Nearby searches need your permitted location and a connected nearby-places data service. Enter a named location for geocoding.',notices:['No location was assumed and no nearby businesses were generated.'],sourceStatus:{places:{configured:true,available:false,nearby:false},fallbackUsed:false}};
  if(params.page!==1)return {...emptyVertical(params),reason:'The connected named-place geocoder returns one page of matches. Place pagination is unavailable.'};
  if([...params.q].length<3||[...params.q].length>120)throw new SearchError('INVALID_PLACE_QUERY','Enter a place name of 3–120 characters.');
  const raw=await geocodeRequest({q:params.q},options);
  if(!Array.isArray(raw.places))throw new SearchError('PLACES_INVALID_RESPONSE','BMap returned an invalid place list.',502);
  if(connection.native&&(!['bmap-v16','bmap-unified-2026'].includes(raw.release)||raw.provider!=='BMap place index'))throw new SearchError('PLACES_INVALID_RESPONSE','The connected public BMap API returned an unexpected source.',502);
  const publicRecords=raw.places.filter(place=>place&&typeof place==='object'&&place.private!==true&&!['private','owner','tenant','internal'].includes(place.visibility)&&!['private','owner','tenant','internal'].includes(place.scope));
  const attribution=cleanText(raw.attribution,300)||[...new Set(publicRecords.map(place=>cleanText(place?.provenance?.attribution,160)).filter(Boolean))].slice(0,5).join('; ');
  if(!attribution&&!(['bmap-v16','bmap-unified-2026'].includes(raw.release)&&raw.places.length===0))throw new SearchError('PLACES_INVALID_RESPONSE','BMap returned places without required source attribution.',502);
  const ownedPlaceIndex=raw.provider==='BMap place index';
  const provider=cleanText(raw.provider,100)||(ownedPlaceIndex?'BMap public place index':'BMap geocoder');
  const retrievedAt=new Date().toISOString();
  const places=publicRecords.slice(0,8).flatMap(place=>{
    if(!place||typeof place!=='object'||place.private===true||['private','owner','tenant','internal'].includes(place.visibility)||['private','owner','tenant','internal'].includes(place.scope))return [];
    const coordinate=value=>(typeof value==='number'||typeof value==='string'&&value.trim()!==''&&/^-?\d+(?:\.\d+)?$/u.test(value))?Number(value):NaN;
    const lat=coordinate(place.lat),lon=coordinate(place.lon),name=cleanText(place.name,130),address=cleanText(place.address,320);
    if(!Number.isFinite(lat)||Math.abs(lat)>90||!Number.isFinite(lon)||Math.abs(lon)>180||!name||!address&&!connection.native)return [];
    const mapUrl=`https://www.openstreetmap.org/?mlat=${encodeURIComponent(lat)}&mlon=${encodeURIComponent(lon)}#map=14/${lat}/${lon}`;
    let bbox=null;
    if(Array.isArray(place.bbox)&&place.bbox.length===4){const values=place.bbox.map(Number);if(values.every(Number.isFinite)&&values[0]>=-180&&values[2]<=180&&values[1]>=-90&&values[3]<=90&&values[0]<=values[2]&&values[1]<=values[3])bbox=values;}
    const provenance=place.provenance&&typeof place.provenance==='object'?{license:cleanText(place.provenance.license,160)||null,attribution:cleanText(place.provenance.attribution,300)||attribution,source:cleanText(place.provenance.source,100)||null,sourceId:cleanText(place.provenance.sourceId,160)||null,url:safeExternalUrl(place.provenance.url),confidence:typeof place.provenance.confidence==='number'&&Number.isFinite(place.provenance.confidence)&&place.provenance.confidence>=0&&place.provenance.confidence<=1?place.provenance.confidence:null,lastVerifiedAt:typeof place.provenance.lastVerifiedAt==='string'&&Number.isFinite(Date.parse(place.provenance.lastVerifiedAt))?new Date(place.provenance.lastVerifiedAt).toISOString():null}:null;
    if(connection.native&&(!provenance?.license||!provenance?.attribution||!provenance?.source||!provenance?.sourceId))return [];
    return [{id:cleanText(place.id,80),name,address,type:cleanText(place.type??place.category,65)||'place',lat,lon,bbox,mapUrl,attribution:provenance?.attribution||attribution,...(provenance?{provenance}:{})}];
  });
  const notices=[ownedPlaceIndex?'Named places come from the permitted public BMap index. Nearby-business rankings, reviews and routing are not provided by Search.':'Named-place coordinates come from the connected geocoder. Nearby-business rankings, reviews, opening hours and routing are not provided.'];
  if(connection.native&&places.length===0)notices.push('The connected public BMap index has no matching place records. No external geocoder was called.');
  if(params.country!=='ALL')notices.push('The connected geocoder does not apply a country filter.');
  if(params.site||params.freshnessDays||params.after||params.before||params.filetype||params.sort==='date')notices.push('Web refinements do not apply to this named-place geocoder.');
  return {query:params.q,category:params.category,page:1,safe:params.safe,country:params.country,available:true,provider,source:ownedPlaceIndex?'bmap-public-index':'bmap-geocoder',hasMore:false,total:places.length,places,attribution,map:{available:true,mode:ownedPlaceIndex?'owned-places':'named-place-geocoding',places,attribution,nearby:false,routing:false},results:places.map(place=>({title:place.name,url:place.mapUrl,displayUrl:'openstreetmap.org',description:place.address||`Coordinates: ${place.lat}, ${place.lon}`,snippet:place.address||`Coordinates: ${place.lat}, ${place.lon}`,category:params.category,source:ownedPlaceIndex?'bmap-public-index':'bmap-geocoder',publisher:provider,place,attribution,provenance:{kind:ownedPlaceIndex?'public-ecosystem':'external-geocoding',provider,sourceUrl:place.provenance?.url||place.mapUrl,retrievedAt,attribution:place.attribution,...place.provenance}})),modules:{quickAnswer:null},relatedQueries:[],notices,sourceStatus:{places:{configured:true,available:true,cached:raw.cached===true,owned:ownedPlaceIndex,mode:connection.mode},fallbackUsed:false},capabilities:{categories:['places','maps'],mode:connection.mode,countryFilter:false,nearby:false,routing:false},privacy:{queryStoredByBazaara:false,providerReceivesQuery:!ownedPlaceIndex,notice:ownedPlaceIndex?'Your query searched the public BMap place index. No external geocoder received it.':'Your submitted place query is sent through BMap to its configured geocoding provider. BMap may temporarily cache place responses.'}};
}
