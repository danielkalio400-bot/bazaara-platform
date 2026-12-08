'use client';
import {useEffect,useRef,useState} from 'react';
import type {Map as LeafletMap,LayerGroup} from 'leaflet';
import type {Point,Route} from './model';
import {mapPinGesture} from './map-pin-gesture';
import {mapPadding,insideLocation,locationCamera,locationRadius,visibleMapCentre,reducedMapMotion,wavingPickupSvg,type LocationView,type LocationFocus} from './map-location-camera';
import {vehicleMarkerSvg,type VehicleAppearance} from './VehicleArt';

import {createVehicleMotion,type VehicleFix} from './vehicle-motion';
import {revealRoute} from './route-reveal';
import type {NearbyCar} from './useNearbyCars';

type Props={nearbyCars?:NearbyCar[];wavingPickup?:boolean;onLocationView?:(value:LocationView)=>void;focus?:LocationFocus|null;pickup:Point|null;dropoff?:Point|null;driver?:VehicleFix|null;route?:Route|null;onPin?:(p:Point)=>void;vehicle?:VehicleAppearance|null;rideClass?:string};
export default function FlatMap({nearbyCars,wavingPickup=false,onLocationView,focus,pickup,dropoff,driver,route,onPin,vehicle,rideClass='GO'}:Props){
 const host=useRef<HTMLDivElement>(null),map=useRef<LeafletMap|null>(null),layer=useRef<LayerGroup|null>(null),pin=useRef(onPin),initial=useRef(pickup),fitted=useRef(''),bounds=useRef<()=>void>(()=>{});
 const [ready,setReady]=useState(false),[failed,setFailed]=useState(false);pin.current=onPin;
 const appliedLocation=useRef<number|null>(null),currentFocus=useRef(focus),locationCallback=useRef(onLocationView),following=useRef(false);currentFocus.current=focus;locationCallback.current=onLocationView;
 const report=(settled:boolean)=>{const m=map.current,f=currentFocus.current,h=host.current;if(!m||!f||!h?.clientWidth||!h.clientHeight||appliedLocation.current!==f.request)return;const c=m.containerPointToLatLng(visibleMapCentre(h)),inside=insideLocation(f.point,{latitude:c.lat,longitude:c.lng});if(settled&&!inside)following.current=false;locationCallback.current?.({request:f.request,inside,settled});};
 const centreLocation=()=>{const m=map.current,f=currentFocus.current,h=host.current;if(!m||!f||!h)return;const view={...locationCamera(f.point,h,true),zoom:m.getZoom()},p=m.project([f.point.latitude,f.point.longitude],view.zoom);p.x+=(view.padding.right-view.padding.left)/2;p.y+=(view.padding.bottom-view.padding.top)/2;m.setView(m.unproject(p,view.zoom),view.zoom,{animate:false});};
 const line=JSON.stringify(route?.geometry.coordinates??[]),appearance=JSON.stringify(vehicle??{});
 useEffect(()=>{
  const gesture=mapPinGesture(point=>pin.current?.(point));
  let cancelled=false,observer:ResizeObserver|undefined;
  void import('leaflet').then(L=>{
   if(cancelled||!host.current)return;
   const p=initial.current,m=L.map(host.current,{zoomControl:false,scrollWheelZoom:false,doubleClickZoom:true,touchZoom:true,zoomAnimation:false,fadeAnimation:false,markerZoomAnimation:false}).setView(p?[p.latitude,p.longitude]:[9.08,8.68],p?15:6);
   map.current=m;layer.current=L.layerGroup().addTo(m);L.control.zoom({position:'bottomleft'}).addTo(m);
   const tiles=L.tileLayer(process.env.NEXT_PUBLIC_DRIVE_TILE_URL||'https://tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© OpenStreetMap contributors',maxZoom:19});let errors=0;
   tiles.on('tileerror',()=>{if(!cancelled&&++errors>3)setFailed(true);});tiles.on('tileload',()=>{if(!cancelled)setFailed(false);});tiles.addTo(m);
   m.on('click',e=>gesture.click({label:`Map location (${e.latlng.lat.toFixed(5)}, ${e.latlng.lng.toFixed(5)})`,latitude:e.latlng.lat,longitude:e.latlng.lng}));
   m.on('dblclick',()=>gesture.doubleClick());m.on('dragstart',()=>{following.current=false;});m.on('move',()=>report(false));m.on('moveend',()=>report(true));
   observer=new ResizeObserver(()=>{if(cancelled||map.current!==m||!host.current?.clientWidth||!host.current.clientHeight)return;m.invalidateSize({pan:false});if(following.current)centreLocation();report(true);});observer.observe(host.current);
   for(const overlay of host.current.closest('.d-journey')?.querySelectorAll('.d-trip-sheet')??[])observer.observe(overlay);
   setReady(true);
  }).catch(()=>{if(!cancelled)setFailed(true);});
  return()=>{gesture.cancel();cancelled=true;observer?.disconnect();bounds.current=()=>{};const m=map.current;map.current=null;layer.current=null;m?.stop();m?.remove();};
 },[]);
  const latestVehicleFix=useRef(driver);
  latestVehicleFix.current=driver;
  const vehicleMotion=useRef<ReturnType<typeof createVehicleMotion>|null>(null);
  const hasVehicle=Boolean(driver);
  useEffect(()=>{
    if(!ready||!hasVehicle)return;
    let cancelled=false;
    let remove:(()=>void)|undefined;
    void import('leaflet').then(L=>{
      const current=map.current,canvas=host.current,point=latestVehicleFix.current;
      if(cancelled||!current||!canvas||!point)return;
      const icon=L.divIcon({className:'d-map-vehicle',html:vehicleMarkerSvg(vehicle,rideClass),iconSize:[32,48],iconAnchor:[16,24]});
      const marker=L.marker([point.latitude,point.longitude],{icon,alt:'Vehicle location'})
        .bindTooltip('Vehicle location').addTo(current);
      remove=()=>{marker.remove();};
      const controller=createVehicleMotion(pose=>{
        marker.setLatLng([pose.latitude,pose.longitude]);
        const artwork=marker.getElement()?.firstElementChild as SVGElement|null|undefined;
        if(artwork)artwork.style.transform='rotate('+pose.heading+'deg)';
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
    void import('leaflet').then(L=>{
      const current=map.current;
      if(cancelled||!current)return;
      for(const car of nearbyCars??[]){
        nearbyMarkers.push(L.marker([car.latitude,car.longitude],{interactive:false,keyboard:false,icon:L.divIcon({className:'d-map-nearby-car',html:vehicleMarkerSvg(null,car.rideClass),iconSize:[24,32],iconAnchor:[12,16]})}).addTo(current));
      }
    });
    return()=>{cancelled=true;nearbyMarkers.forEach(marker=>marker.remove());};
  },[ready,nearbyCars]);
 useEffect(()=>{
  if(!ready)return;let cancelled=false;
  let stopReveal=()=>{};
  void import('leaflet').then(L=>{
   const m=map.current,g=layer.current,canvas=host.current;if(cancelled||!m||!g||!canvas)return;g.clearLayers();
   if(pickup&&wavingPickup)L.marker([pickup.latitude,pickup.longitude],{icon:L.divIcon({className:'d-map-pickup-waving',html:wavingPickupSvg(),iconSize:[56,84],iconAnchor:[28,84]})}).bindTooltip('Pickup: '+pickup.label).addTo(g);
   else if(pickup)L.circleMarker([pickup.latitude,pickup.longitude],{radius:8,color:'#fff',weight:3,fillColor:'#075bff',fillOpacity:1}).bindTooltip('Pickup').addTo(g);
   if(dropoff)L.marker([dropoff.latitude,dropoff.longitude],{icon:L.divIcon({className:'d-map-pin',html:'<span></span>',iconSize:[28,34],iconAnchor:[14,32]})}).bindTooltip('Destination').addTo(g);
   if(route?.geometry.coordinates.length){
    const line=L.polyline([],{weight:5,color:'#075bff'}).addTo(g);
    stopReveal=revealRoute(canvas,route.geometry.coordinates,visible=>{
     if(map.current===m)line.setLatLngs(visible.map(([x,y])=>[y,x]));
    });
   }
   const points:[number,number][]=route?.geometry.coordinates.length?route.geometry.coordinates.map(([x,y])=>[y,x]):[pickup,dropoff,latestVehicleFix.current].filter((p):p is Point=>Boolean(p)).map(p=>[p.latitude,p.longitude]);
   const fit=()=>{
    if(cancelled||map.current!==m||!points.length||!host.current?.clientWidth||!host.current.clientHeight)return;
    const padding=mapPadding(host.current);
    m.fitBounds(L.latLngBounds(points),{paddingTopLeft:[padding.left,padding.top],paddingBottomRight:[padding.right,padding.bottom],maxZoom:16,animate:false});
   };bounds.current=fit;
   const key=JSON.stringify([pickup?.latitude,pickup?.longitude,dropoff?.latitude,dropoff?.longitude,line]);if(fitted.current!==key){fitted.current=key;fit();}
  });
  return()=>{cancelled=true;stopReveal();};
 },[ready,pickup?.latitude,pickup?.longitude,dropoff?.latitude,dropoff?.longitude,line,wavingPickup]);
 useEffect(()=>{
  if(!ready||!focus)return;let stopped=false,marker:import('leaflet').CircleMarker|undefined,circle:import('leaflet').Circle|undefined;
  void import('leaflet').then(L=>{const m=map.current;if(stopped||!m||!host.current)return;
   const reduced=reducedMapMotion(host.current),view=locationCamera(focus.point,host.current,reduced);following.current=true;
   circle=L.circle([focus.point.latitude,focus.point.longitude],{radius:locationRadius(focus.point),color:'#0875ff',weight:1,opacity:.35,fillColor:'#0875ff',fillOpacity:.14,interactive:false}).addTo(m);
   marker=L.circleMarker([focus.point.latitude,focus.point.longitude],{radius:9,color:'#fff',weight:3,fillColor:'#0875ff',fillOpacity:1}).bindTooltip('Your current location').addTo(m);
   const centre=m.project([focus.point.latitude,focus.point.longitude],view.zoom);centre.x+=(view.padding.right-view.padding.left)/2;centre.y+=(view.padding.bottom-view.padding.top)/2;
   m.stop();appliedLocation.current=focus.request;
   const target=m.unproject(centre,view.zoom);
   // Leaflet only animates once the canvas has a visible viewport.
   const animate=!reduced&&host.current.clientWidth>0&&host.current.clientHeight>0;
   if(animate)m.flyTo(target,view.zoom,{duration:view.duration/1000});
   else m.setView(target,view.zoom,{animate:false});
   if(!animate)report(true);
  });return()=>{stopped=true;marker?.remove();circle?.remove();};
 },[ready,focus?.request]);
 return <div className="d-map"><div ref={host} className="d-map-canvas" aria-label="Trip map"/>{failed&&<div className="d-map-failure" role="status">Map tiles are unavailable. Address search remains available.</div>}</div>;
}
