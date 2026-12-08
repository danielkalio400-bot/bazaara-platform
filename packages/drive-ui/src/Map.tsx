'use client';
import {useEffect,useRef,useState} from 'react';
import type {Map as VectorMap,Marker,GeoJSONSource} from 'maplibre-gl';
import type {Point,Route} from './model';
import {vehicleMarkerSvg,type VehicleAppearance} from './VehicleArt';
import FlatMap from './FlatMap';
import {mapPinGesture} from './map-pin-gesture';
import {mapPadding,accuracyPolygon,insideLocation,locationCamera,visibleMapCentre,reducedMapMotion,wavingPickupSvg,type LocationView,type LocationFocus} from './map-location-camera';

import {createVehicleMotion,type VehicleFix} from './vehicle-motion';
import {revealRoute} from './route-reveal';
import type {NearbyCar} from './useNearbyCars';

const libertyStyle = 'https://tiles.openfreemap.org/styles/liberty';
const libertySpriteAliases = new Map([
  ['gate', 'entrance'],
  ['ferry_terminal', 'ferry'],
  ['swimming_pool', 'swimming'],
]);

type Props={draggablePickup?:boolean;nearbyCars?:NearbyCar[];showFitControl?:boolean;wavingPickup?:boolean;onLocationView?:(value:LocationView)=>void;focus?:LocationFocus|null;pickup:Point|null;dropoff?:Point|null;driver?:VehicleFix|null;route?:Route|null;onPin?:(p:Point)=>void;vehicle?:VehicleAppearance|null;rideClass?:string};
export default function DriveMap({draggablePickup=false,nearbyCars,showFitControl=true,wavingPickup=false,onLocationView,focus,pickup,dropoff,driver,route,onPin,vehicle,rideClass='GO'}:Props) {
  const host=useRef<HTMLDivElement>(null),map=useRef<VectorMap|null>(null),markers=useRef<Marker[]>([]),pin=useRef(onPin),fitted=useRef(''),initial=useRef(pickup),bounds=useRef<()=>void>(()=>{});
  const [ready,setReady]=useState(false),[flat,setFlat]=useState(false),[failed,setFailed]=useState(false);
  pin.current=onPin;
  const appliedLocation=useRef<number|null>(null),currentFocus=useRef(focus),locationCallback=useRef(onLocationView),following=useRef(false);currentFocus.current=focus;locationCallback.current=onLocationView;
  const report=(settled:boolean)=>{const m=map.current,f=currentFocus.current,h=host.current;if(!m||!f||!h?.clientWidth||!h.clientHeight||appliedLocation.current!==f.request)return;const centre=m.unproject(visibleMapCentre(h)),inside=insideLocation(f.point,{latitude:centre.lat,longitude:centre.lng});if(settled&&!inside)following.current=false;locationCallback.current?.({request:f.request,inside,settled});};
  const line=JSON.stringify(route?.geometry.coordinates??[]),appearance=JSON.stringify(vehicle??{});
  useEffect(()=>{
    const gesture=mapPinGesture(point=>pin.current?.(point));
    let stopped=false,observer:ResizeObserver|undefined,timeout:ReturnType<typeof setTimeout>|undefined;
    void import('maplibre-gl').then(L=>{
      if(stopped||!host.current)return;
      try {
        L.setWorkerUrl(process.env.NEXT_PUBLIC_DRIVE_MAP_WORKER_URL||'/drive-map/maplibre-gl-worker.mjs');
        const p=initial.current;
        const style = process.env.NEXT_PUBLIC_DRIVE_MAP_STYLE_URL || libertyStyle;
        const m=new L.Map({container:host.current,style,center:p?[p.longitude,p.latitude]:[8.68,9.08],zoom:p?15:5,pitch:0,bearing:0,attributionControl:false,renderWorldCopies:false,doubleClickZoom:true,touchZoomRotate:true});
        if (style === libertyStyle) {
          m.on('styleimagemissing', ({id}) => {
            const alias = libertySpriteAliases.get(id);
            if (!alias || m.hasImage(id)) return;
            const sprite = m.getImage(alias);
            if (sprite) m.addImage(id, sprite.data, { pixelRatio: sprite.pixelRatio, sdf: sprite.sdf });
          });
        }
        map.current=m;m.addControl(new L.NavigationControl({showCompass:true}),'bottom-left');m.addControl(new L.AttributionControl({compact:true}),'top-left');m.scrollZoom.disable();
        const fallback=()=>{if(stopped||map.current!==m)return;gesture.cancel();if(timeout)clearTimeout(timeout);observer?.disconnect();markers.current.forEach(marker=>marker.remove());markers.current=[];map.current=null;m.remove();setReady(false);setFlat(true);};
        observer=new ResizeObserver(()=>{if(stopped||map.current!==m||!host.current?.clientWidth||!host.current.clientHeight)return;m.resize();if(following.current&&currentFocus.current)m.jumpTo({...locationCamera(currentFocus.current.point,host.current,true),zoom:m.getZoom(),bearing:m.getBearing(),pitch:m.getPitch()});report(true);});observer.observe(host.current);
        const journey=host.current.closest('.d-journey');
        for(const overlay of journey?.querySelectorAll('.d-trip-sheet,.d-home-hero')??[])observer.observe(overlay);
        m.on('click',e=>gesture.click({label:`Map location (${e.lngLat.lat.toFixed(5)}, ${e.lngLat.lng.toFixed(5)})`,latitude:e.lngLat.lat,longitude:e.lngLat.lng}));
        m.on('dblclick',()=>gesture.doubleClick());
        m.on('dragstart',()=>{following.current=false;});m.on('move',()=>report(false));m.on('moveend',()=>report(true));
        let errors=0;m.on('error',event=>{if(stopped||map.current!==m)return;if(/GPU|WebGL|context.*(?:create|initial)/i.test(event.error?.message??'')){fallback();return;}if(++errors>=3){if(!m.isStyleLoaded()){fallback();return;}setFailed(true);}});m.on('idle',()=>{if(!stopped&&map.current===m&&m.areTilesLoaded())setFailed(false);});
        timeout=setTimeout(()=>{if(!stopped&&map.current===m&&!m.isStyleLoaded())fallback();},12000);
        m.on('load',()=>{
          if(stopped||map.current!==m)return;
          if(timeout)clearTimeout(timeout);
          // Keep the provider street style light and readable.
          m.addSource('drive-route',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
          m.addLayer({id:'drive-route-casing',type:'line',source:'drive-route',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#ffffff','line-width':10,'line-opacity':.9}});
          m.addLayer({id:'drive-route-line',type:'line',source:'drive-route',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#0875ff','line-width':6}});
          setReady(true);setFailed(false);
        });
      }catch{if(!stopped){map.current?.remove();map.current=null;setFlat(true);}}
    }).catch(()=>{if(!stopped)setFlat(true);});
    return()=>{gesture.cancel();stopped=true;if(timeout)clearTimeout(timeout);observer?.disconnect();markers.current.forEach(m=>m.remove());markers.current=[];map.current?.remove();map.current=null;};
  },[]);
  const latestVehicleFix=useRef(driver);
  latestVehicleFix.current=driver;
  const vehicleMotion=useRef<ReturnType<typeof createVehicleMotion>|null>(null);
  const hasVehicle=Boolean(driver);
  useEffect(()=>{
    if(!ready||!hasVehicle)return;
    let cancelled=false;
    let remove:(()=>void)|undefined;
    void import('maplibre-gl').then(L=>{
      const current=map.current,canvas=host.current,point=latestVehicleFix.current;
      if(cancelled||!current||!canvas||!point)return;
      const element=document.createElement('div');
      element.className='d-vector-marker vehicle';
      element.setAttribute('role','img');
      element.setAttribute('aria-label','Vehicle location');
      element.innerHTML=vehicleMarkerSvg(vehicle,rideClass);
      const marker=new L.Marker({element,rotationAlignment:'map',pitchAlignment:'map'})
        .setLngLat([point.longitude,point.latitude]).addTo(current);
      remove=()=>{marker.remove();};
      const controller=createVehicleMotion(pose=>{
        marker.setLngLat([pose.longitude,pose.latitude]).setRotation(pose.heading);
      },()=>document.hidden||reducedMapMotion(canvas));
      vehicleMotion.current=controller;
      controller.update(point);
    });
    return()=>{
      cancelled=true;
      vehicleMotion.current?.stop();
      vehicleMotion.current=null;
      remove?.();
    };
  },[ready,hasVehicle,appearance,rideClass]);
  useEffect(()=>{
    if(driver)vehicleMotion.current?.update(driver);
  },[driver]);
  useEffect(()=>{
    if(!ready)return;
    let cancelled=false;
    const nearbyMarkers: {remove():unknown}[]=[];
    void import('maplibre-gl').then(L=>{
      const current=map.current;
      if(cancelled||!current)return;
      for(const car of nearbyCars??[]){
        const element=document.createElement('div');
        element.className='d-vector-marker nearby-vehicle';
        element.innerHTML=vehicleMarkerSvg(null,car.rideClass);
        element.setAttribute('aria-hidden','true');
        nearbyMarkers.push(new L.Marker({element}).setLngLat([car.longitude,car.latitude]).addTo(current));
      }
    });
    return()=>{cancelled=true;nearbyMarkers.forEach(marker=>marker.remove());};
  },[ready,nearbyCars]);
  useEffect(()=>{
    if(!ready)return;
    let cancelled=false;
    let stopReveal=()=>{};
    void import('maplibre-gl').then(L=>{
      const m=map.current,canvas=host.current;if(cancelled||!m||!canvas)return;
      markers.current.forEach(marker=>marker.remove());markers.current=[];
      const add=(point:Point,kind:string)=>{const el=document.createElement('div');el.className='d-vector-marker '+kind;el.setAttribute('role','img');el.setAttribute('aria-label',point.label);el.title=point.label;if(kind==='pickup'&&wavingPickup){el.className+=' waving';el.innerHTML=wavingPickupSvg();}else{const inner=document.createElement('span');el.appendChild(inner);}const marker=new L.Marker({element:el,anchor:kind==='destination'||kind==='pickup'&&wavingPickup?'bottom':'center'}).setLngLat([point.longitude,point.latitude]).addTo(m);markers.current.push(marker);return marker;};
      if(pickup){
        const marker = add(pickup,'pickup');
        if (draggablePickup) marker.setDraggable(true).on('dragend', () => {
          const point = marker.getLngLat();
          pin.current?.({label: 'Operating area pin', latitude: point.lat, longitude: point.lng});
        });
      }
      if(dropoff)add(dropoff,'destination');
      const source=m.getSource('drive-route') as GeoJSONSource|undefined;
      const coordinates=route?.geometry.coordinates??[];
      stopReveal=revealRoute(canvas,coordinates,visible=>{
        if(map.current!==m)return;
        source?.setData({type:'FeatureCollection',features:visible.length>1
          ?[{type:'Feature',properties:{},geometry:{type:'LineString',coordinates:visible}}]:[]});
      });
      const points:[number,number][]=route?.geometry.coordinates.length?route.geometry.coordinates:[pickup,dropoff,latestVehicleFix.current].filter((p):p is Point=>Boolean(p)).map(p=>[p.longitude,p.latitude]);
      const fit=()=>{if(!points.length||map.current!==m||!host.current?.clientWidth||!host.current.clientHeight)return;const box=new L.LngLatBounds(points[0]!,points[0]!);points.forEach(p=>box.extend(p));const padding=mapPadding(host.current);m.setPadding({top:0,bottom:0,left:0,right:0});m.fitBounds(box,{padding,bearing:m.getBearing(),maxZoom:16,duration:reducedMapMotion(host.current)?0:700});};bounds.current=fit;
      const key=JSON.stringify([pickup?.latitude,pickup?.longitude,dropoff?.latitude,dropoff?.longitude,line]);if(fitted.current!==key){fitted.current=key;fit();}
    });
    return()=>{cancelled=true;stopReveal();};
  },[ready,pickup?.latitude,pickup?.longitude,dropoff?.latitude,dropoff?.longitude,line,wavingPickup,draggablePickup]);
  useEffect(()=>{
    if(!ready||flat||!focus)return;let stopped=false,marker:Marker|undefined;
    void import('maplibre-gl').then(L=>{const m=map.current;if(stopped||!m||!host.current)return;
      const reduced=reducedMapMotion(host.current);following.current=true;
      const source='drive-accuracy';if(!m.getSource(source)){m.addSource(source,{type:'geojson',data:accuracyPolygon(focus.point)});m.addLayer({id:'drive-accuracy-fill',type:'fill',source,paint:{'fill-color':'#0875ff','fill-opacity':.14}});m.addLayer({id:'drive-accuracy-line',type:'line',source,paint:{'line-color':'#0875ff','line-width':1,'line-opacity':.35}});}else (m.getSource(source) as GeoJSONSource).setData(accuracyPolygon(focus.point));
      const el=document.createElement('div');el.className='d-current-location-marker';el.setAttribute('role','img');el.setAttribute('aria-label','Your current location');
      marker=new L.Marker({element:el}).setLngLat([focus.point.longitude,focus.point.latitude]).addTo(m);
      m.stop();appliedLocation.current=focus.request;m.flyTo(locationCamera(focus.point,host.current,reduced));if(reduced)report(true);
    });return()=>{stopped=true;marker?.remove();};
  },[ready,flat,focus?.request]);
  if(flat)return <FlatMap nearbyCars={nearbyCars} wavingPickup={wavingPickup} onLocationView={onLocationView} focus={focus} pickup={pickup} dropoff={dropoff} driver={driver} route={route} onPin={onPin} vehicle={vehicle} rideClass={rideClass}/>;
  return <div className="d-map d-vector-map"><div ref={host} className="d-map-canvas" aria-label="Live trip map"/>{showFitControl&&<div className="d-map-tools"><button aria-label="Fit trip on map" onClick={()=>bounds.current()}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="6"/><path d="M12 1v5m0 12v5M1 12h5m12 0h5"/></svg></button></div>}{failed&&<div className="d-map-failure" role="status">Map is unavailable. You can still enter your pickup and destination.</div>}</div>;
}
