"use client";
import { useEffect, useRef, useState } from 'react';
import type { Map as LeafletMap, LayerGroup } from 'leaflet';
type Point = { latitude: number; longitude: number };
export default function RoadMap({ pickup, dropoff, route, driver, onPin }: { pickup: Point; dropoff?: Point; driver?: Point; route?: { coordinates: [number, number][] } | null; onPin: (point: Point) => void }) {
  const host = useRef<HTMLDivElement>(null), map = useRef<LeafletMap | null>(null), layers = useRef<LayerGroup | null>(null), callback = useRef(onPin);
  const [ready, setReady] = useState(false); const fitted = useRef(""); const routeKey = JSON.stringify(route?.coordinates ?? []); callback.current = onPin;
  useEffect(() => {
    let cancelled = false;
    void import('leaflet').then(L => {
      if (cancelled || !host.current) return;
      const instance = L.map(host.current, { zoomControl: false }).setView([pickup.latitude, pickup.longitude], 14);
      L.control.zoom({ position: 'topright' }).addTo(instance);
      L.tileLayer(process.env.NEXT_PUBLIC_DRIVE_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '&copy; OpenStreetMap contributors', maxZoom: 19 }).addTo(instance);
      layers.current = L.layerGroup().addTo(instance); map.current = instance;
      instance.on('click', event => callback.current({ latitude: event.latlng.lat, longitude: event.latlng.lng }));
      setReady(true);
    });
    return () => { cancelled = true; map.current?.remove(); map.current = null; layers.current = null; };
  }, []);
  useEffect(() => {
    if (!ready || !map.current || !layers.current) return;
    void import('leaflet').then(L => {
      const layer = layers.current, instance = map.current; if (!layer || !instance) return;
      layer.clearLayers();
      L.circleMarker([pickup.latitude, pickup.longitude], { radius: 9, fillColor: '#00c2b8', fillOpacity: 1, color: '#043c42', weight: 3 }).bindTooltip('Pickup').addTo(layer);
      if (dropoff) L.circleMarker([dropoff.latitude, dropoff.longitude], { radius: 9, fillColor: '#fff', fillOpacity: 1, color: '#092d46', weight: 3 }).bindTooltip('Destination').addTo(layer);
      if (driver) L.circleMarker([driver.latitude, driver.longitude], { radius: 8, fillColor: "#2e6bff", fillOpacity: 1, color: "#fff", weight: 3 }).bindTooltip("Driver").addTo(layer);
      if (route?.coordinates.length) L.polyline(route.coordinates.map(([lon, lat]) => [lat, lon]), { color: '#087c83', weight: 5 }).addTo(layer);
      const points: [number, number][] = route?.coordinates.length ? route.coordinates.map(([lon, lat]) => [lat, lon]) : [[pickup.latitude, pickup.longitude], ...(dropoff ? [[dropoff.latitude, dropoff.longitude] as [number, number]] : [])];
      const boundsKey = JSON.stringify([pickup, dropoff, routeKey]); if (fitted.current === boundsKey) return; fitted.current = boundsKey;
      if (points.length > 1) instance.fitBounds(L.latLngBounds(points), { paddingTopLeft: [25, 80], paddingBottomRight: [25, 190], maxZoom: 15 }); else instance.setView(points[0]!, 15);
    });
  }, [ready, pickup.latitude, pickup.longitude, dropoff?.latitude, dropoff?.longitude, routeKey, driver?.latitude, driver?.longitude]);
  return <div className="drive-road-map" ref={host} role="region" aria-label="Pickup and destination map" />;
}
