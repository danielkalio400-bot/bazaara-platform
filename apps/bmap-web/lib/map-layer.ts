import type {PublishedLayer} from '../components/MapAccountTools';

/** MapLibre can report unwrapped longitudes beyond one world. The API accepts
 * bounded longitudes and west > east for a region crossing the date line. */
export function normalizedViewport(values:number[]|null):number[]|null {
  if(!values || values.length!==4 || !values.every(Number.isFinite))return null;
  const [west,south,east,north]=values, bottom=Math.max(-90,Math.min(90,south)), top=Math.max(-90,Math.min(90,north));
  if(bottom>=top)return null;
  if(Math.abs(east-west)>=360)return [-180,bottom,180,top];
  const wrap=(longitude:number)=>((longitude+180)%360+360)%360-180;
  return [wrap(west),bottom,wrap(east),top];
}

/** Wait for the actual renderer to load this view. Adding a source only queues
 * work; it is not evidence that a remote style, DEM or raster tile is usable. */
export function applyPublishedLayer(map:any, layer:PublishedLayer, signal:AbortSignal, timeoutMs=20_000):Promise<void> {
  if(!layer.url || !layer.available)return Promise.reject(Error('This layer is unavailable.'));
  if(!['style','terrain','satellite','traffic','transit'].includes(layer.kind))return Promise.reject(Error('Unsupported map layer.'));
  if(signal.aborted)return Promise.reject(new DOMException('Layer selection cancelled.','AbortError'));
  const id='published-'+layer.id, style=layer.kind==='style', previousStyle=style ? map.getStyle() : null, previousTerrain=layer.kind==='terrain' ? map.getTerrain?.() : null;
  let added=false;
  return new Promise((resolve,reject)=>{
    let settled=false, timer:ReturnType<typeof setTimeout>, checkTimer:ReturnType<typeof setTimeout>;
    const cleanup=()=>{clearTimeout(timer);clearTimeout(checkTimer);for(const event of ['style.load','sourcedata','idle'])map.off(event,check);map.off('error',error);signal.removeEventListener('abort',abort);};
    const rollback=()=>{
      try {
        if(style && previousStyle)map.setStyle(previousStyle,{diff:false});
        if(!style && added){if(layer.kind==='terrain')map.setTerrain(previousTerrain||null);if(map.getLayer?.(id))map.removeLayer(id);if(map.getSource(id))map.removeSource(id);}
      }catch{/* The existing connection error remains visible to the user. */}
    };
    const complete=(failure?:Error)=>{
      if(settled)return;settled=true;cleanup();
      if(failure){rollback();reject(failure);}else resolve();
    };
    function check(){
      if(settled)return;
      try {
        if(!map.isStyleLoaded?.())return;
        if(!style && !map.isSourceLoaded(id))return;
        if(map.areTilesLoaded && !map.areTilesLoaded())return;
        complete();
      }catch{/* Sources may not exist until the renderer installs the style. */}
    }
    function error(event:any){
      if(event?.sourceId && !style && event.sourceId!==id)return;
      complete(Error(`${layer.name} could not load. Check the source connection or choose another layer.`));
    }
    function abort(){complete(new DOMException('Layer selection cancelled.','AbortError'));}
    for(const event of ['style.load','sourcedata','idle'])map.on(event,check);
    map.on('error',error);signal.addEventListener('abort',abort,{once:true});
    timer=setTimeout(()=>complete(Error(`${layer.name} did not finish loading. The previous view is preserved.`)),timeoutMs);
    try {
      if(style)map.setStyle(layer.url,{diff:false});
      else if(!map.getSource(id)){
        added=true;
        if(layer.kind==='terrain'){
          map.addSource(id,{type:'raster-dem',tiles:[layer.url],tileSize:layer.tileSize||512,encoding:layer.encoding,attribution:layer.attribution});
          map.setTerrain({source:id,exaggeration:1});
        }else{
          map.addSource(id,{type:'raster',tiles:[layer.url],tileSize:layer.tileSize||512,attribution:layer.attribution});
          map.addLayer({id,type:'raster',source:id,paint:{'raster-opacity':layer.kind==='satellite'?1:.65}});
        }
      }
      checkTimer=setTimeout(check,0);
    }catch(caught){complete(caught instanceof Error ? caught : Error('Layer could not load.'));}
  });
}
