import {fileSync} from '../../../packages/platform-sync/src/node-file.mjs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { list, create, remove } from './store.mjs';
import { PlaceIndex, RELEASE, bad, coordinate } from './place-index.mjs';
import { createProviders } from './providers.mjs';
import { encodePin, decodePin } from './pins.mjs';
import {MapPlatform,mapLayers} from './platform.mjs';

function json(res,status,data){res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer'});res.end(JSON.stringify(data));}
async function body(req,max=32_768){const parts=[];let size=0;for await(const chunk of req){size+=chunk.byteLength;if(size>max)throw bad('Payload exceeds the allowed size.',413);parts.push(chunk);}try{return size?JSON.parse(Buffer.concat(parts).toString('utf8')):{};}catch{throw bad('Invalid JSON payload.');}}
function equalSecret(actual,expected){if(typeof actual!=='string'||!expected)return false;const a=Buffer.from(actual),b=Buffer.from(expected);return a.length===b.length&&crypto.timingSafeEqual(a,b);}
function user(req,env){if(!equalSecret(req.headers['x-bazaara-internal'],env.PRODUCT_INTERNAL_SECRET))throw bad('A trusted BazID service is required.',401);const id=req.headers['x-bazaara-user'];if(typeof id!=='string'||!id||id.length>128||!/^[a-zA-Z0-9._:-]+$/.test(id)||id==='local-dev')throw bad('A verified BazID account is required.',401);return id;}
function operator(req,env){const authorization=req.headers.authorization;if(!equalSecret(typeof authorization==='string'&&authorization.startsWith('Bearer ')?authorization.slice(7):'',env.BMAP_ADMIN_TOKEN))throw bad('An operator token is required.',401);return 'operator';}
function searchOptions(params){for(const key of params.keys())if(params.getAll(key).length!==1)throw bad('Query parameters must not be repeated.');return {q:params.get('q')||'',bbox:params.get('bbox'),lat:params.get('lat'),lon:params.get('lon')??params.get('lng'),radius:params.get('radius'),category:params.get('category')||'',limit:params.get('limit')||20};}

/** Public map reads are independent of identity. Private and administrative writes have separate trust boundaries. */
export function createServer({env=process.env,index=new PlaceIndex(),providers=createProviders({env})}={}){
  const platform=new MapPlatform(index,{env});
  const requests=new Map();
  const server=http.createServer(async(req,res)=>{try{
    const url=new URL(req.url||'/','http://localhost');if(await fileSync(req,res,{root:process.env.DATA_DIR||'.data',secret:process.env.PRODUCT_INTERNAL_SECRET||'',encoding:'safe'}))return;let pathname=url.pathname.replace(/^\/api\/v1(?=\/)/,'/v1');
    if(req.method==='GET'&&pathname==='/health/live')return json(res,200,{ok:true,service:'bmap-api',release:RELEASE});
    if(req.method==='GET'&&(pathname==='/health/ready'||pathname==='/v1/capabilities'))return json(res,200,{ok:true,service:'bmap-api',release:RELEASE,storage:'sqlite-canonical-place-index',configured:index.count()>0||providers.capabilities().geocoding,publicPlaces:index.count(),...providers.capabilities(),places:true,autocomplete:true,pins:true,contributions:true,saved:true,collections:true,developerKeys:true,offlinePlaces:true,offlineTiles:false,offlineRouting:false,layers:mapLayers(env),locationHistory:false,telemetry:false});
    const key=req.socket.remoteAddress||'unknown',now=Date.now();let window=requests.get(key);if(!window||window.reset<=now){window={reset:now+60_000,count:0};requests.set(key,window);}if(++window.count>120)throw bad('Too many map requests. Please wait a minute.',429);if(requests.size>5000)for(const [ip,item]of requests)if(item.reset<=now)requests.delete(ip);
    if(req.method==='GET'&&pathname==='/v1/layers')return json(res,200,{layers:mapLayers(env)});
    if(req.method==='GET'&&pathname==='/v1/offline/places')return json(res,200,platform.offlinePack({bbox:url.searchParams.get('bbox')}));
    if(pathname.startsWith('/v1/developer/')){
      const authorization=req.headers.authorization;
      if(typeof authorization!=='string'||!authorization.startsWith('Bearer '))throw bad('A scoped developer key is required.',401);
      const token=authorization.slice(7);
      if(req.method==='GET'&&pathname==='/v1/developer/places'){const quota=platform.consume(token,'places:read');return json(res,200,{...index.search(searchOptions(url.searchParams)),quota});}
      if(req.method==='GET'&&pathname==='/v1/developer/geocode'){const quota=platform.consume(token,'geocode:read');return json(res,200,{...await providers.geocode(url.searchParams.get('q')||''),quota});}
      if(req.method==='POST'&&pathname==='/v1/developer/routes'){const quota=platform.consume(token,'routes:read');return json(res,200,{...await providers.route(await body(req),id=>index.get(id)),quota});}
      throw bad('Unknown developer endpoint.',404);
    }
    if(pathname==='/v1/collections'){const account=user(req,env);if(req.method==='GET')return json(res,200,{collections:platform.collections(account)});if(req.method==='POST')return json(res,201,{collection:platform.createCollection(account,await body(req))});}
    const collection=pathname.match(/^\/v1\/collections\/(col_[a-zA-Z0-9-]+)(?:\/places(?:\/(plc_[a-zA-Z0-9_-]{8,60}))?)?$/);
    if(collection){const account=user(req,env);if(req.method==='POST'&&pathname.endsWith('/places'))return json(res,200,{collection:platform.addPlace(account,collection[1],await body(req))});if(req.method==='DELETE'&&(collection[2]||!pathname.endsWith('/places')))return json(res,200,{removed:collection[2]?platform.removePlace(account,collection[1],collection[2]):platform.deleteCollection(account,collection[1])});throw bad('Unsupported collection operation.',405);}
    if(pathname==='/v1/developer-keys'){const account=user(req,env);if(req.method==='GET')return json(res,200,{keys:platform.keys(account)});if(req.method==='POST')return json(res,201,{key:platform.createKey(account,await body(req))});}
    const developerKey=pathname.match(/^\/v1\/developer-keys\/(key_[a-zA-Z0-9-]+)$/);if(developerKey&&req.method==='DELETE')return json(res,200,platform.revokeKey(user(req,env),developerKey[1]));
    if(req.method==='GET'&&['/v1/search','/v1/autocomplete','/v1/nearby'].includes(pathname)){
      const options=searchOptions(url.searchParams);if(pathname==='/v1/nearby'&&!options.radius)options.radius=5000;
      if(pathname==='/v1/nearby'&&options.lat==null)throw bad('Nearby search requires a coordinate pair.');
      const found=index.search({...options,prefix:pathname==='/v1/autocomplete'});
      if(pathname==='/v1/search'&&found.places.length===0&&options.q&&url.searchParams.get('geocode')==='1'){
        const result=await providers.geocode(options.q);const fresh=result.places.filter(record=>!index.get(record.id));if(fresh.length)index.import(fresh,'geocoder');
        return json(res,200,{...index.search(options),provider:result.provider,attribution:result.attribution,cached:result.cached,release:RELEASE});
      }
      return json(res,200,{...found,provider:'BMap place index',release:RELEASE});
    }
    if(req.method==='GET'&&pathname==='/v1/reverse'){const result=await providers.geocode('',{reverse:true,lat:coordinate(url.searchParams.get('lat'),90),lon:coordinate(url.searchParams.get('lon')??url.searchParams.get('lng'),180)});const fresh=result.places.filter(record=>!index.get(record.id));if(fresh.length)index.import(fresh,'geocoder');return json(res,200,result);}
    const place=pathname.match(/^\/v1\/places\/(plc_[a-zA-Z0-9_-]{8,60})$/);if(req.method==='GET'&&place){const found=index.get(place[1]);return json(res,found?200:404,found?{place:found}:{error:'Place not found.'});}
    if(req.method==='POST'&&pathname==='/v1/routes')return json(res,200,await providers.route(await body(req),id=>index.get(id)));
    if(req.method==='GET'&&pathname==='/v1/pins'){const code=url.searchParams.get('pin');return json(res,200,code?decodePin(code):{pin:encodePin(url.searchParams.get('lat'),url.searchParams.get('lon')??url.searchParams.get('lng')),postalAddress:false,algorithm:'BM1 / WGS84 microdegrees'});}
    if(req.method==='POST'&&pathname==='/v1/admin/places/import'){const actor=operator(req,env),input=await body(req,1_000_000);if(input.indexPermission!==true)throw bad('Confirm indexPermission for the licensed public place records.');const places=index.import(input.places,actor);return json(res,201,{imported:places.length,places});}
    const versions=pathname.match(/^\/v1\/admin\/places\/(plc_[a-zA-Z0-9_-]{8,60})\/versions$/);if(req.method==='GET'&&versions){operator(req,env);return json(res,200,{versions:index.versions(versions[1])});}
    const restore=pathname.match(/^\/v1\/admin\/places\/(plc_[a-zA-Z0-9_-]{8,60})\/restore$/);if(req.method==='POST'&&restore){const actor=operator(req,env),input=await body(req);return json(res,200,{place:index.restore(restore[1],input.version,actor)});}
    const review=pathname.match(/^\/v1\/admin\/contributions\/(edit_[a-zA-Z0-9-]+)$/);if(req.method==='POST'&&review){const reviewer=operator(req,env);return json(res,200,index.review(review[1],{...await body(req),reviewer}));}
    if(pathname==='/v1/saved'){const account=user(req,env);if(req.method==='GET')return json(res,200,{saved:index.saved(account)});if(req.method==='POST'){const input=await body(req);return json(res,201,{saved:index.save(account,input.placeId,input.label)});}}
    const saved=pathname.match(/^\/v1\/saved\/(plc_[a-zA-Z0-9_-]{8,60})$/);if(req.method==='DELETE'&&saved){const account=user(req,env);return json(res,200,{removed:index.unsave(account,saved[1])});}
    if(pathname==='/v1/contributions'){const account=user(req,env);if(req.method==='GET')return json(res,200,{contributions:index.contributions(account)});if(req.method==='POST')return json(res,201,index.contribute(account,await body(req)));}
    if(pathname==='/v1/items'){const account=user(req,env);if(req.method==='GET')return json(res,200,{items:await list(account)});if(req.method==='POST')return json(res,201,{item:await create(account,await body(req))});}
    const item=pathname.match(/^\/v1\/items\/([^/]+)$/);if(req.method==='DELETE'&&item){const account=user(req,env);const removed=await remove(account,decodeURIComponent(item[1]));return json(res,removed?200:404,{ok:removed});}
    return json(res,404,{error:'Not found.'});
  }catch(error){return json(res,Number(error?.status)||400,{error:Number(error?.status)>=500?'The configured map service could not complete this request.':error instanceof Error?error.message:'Request failed.'});}});
  server.on('close',()=>index.close());return server;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)createServer().listen(Number(process.env.PORT||4038),'127.0.0.1',()=>console.log('[BAZAARA] BMap v16 API listening on http://127.0.0.1:'+Number(process.env.PORT||4038)));
