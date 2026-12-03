'use client';
import { useEffect, useRef, useState } from 'react';
import { Dialog, Field, Notice } from '../../../packages/flagship-ui/src/core';
export type RoadRoute = { id: string; mode: string; distanceMeters: number; durationSeconds: number; geometry: { type: 'LineString'; coordinates: [number, number][] }; maneuvers: { instruction: string; distanceMeters: number; durationSeconds: number }[]; provenance: { graphVersion: string; attribution: string }; };
type Point = { name?: string; lat: number; lon: number };
export default function BMapDirections({ destination, origin, locate, close, showRoute }: { destination: Point; origin: Point | null; locate: () => void; close: () => void; showRoute: (route: RoadRoute) => void }) {
  const [latitude, setLatitude] = useState(origin ? String(origin.lat) : ''); const [longitude, setLongitude] = useState(origin ? String(origin.lon) : '');
  const [mode, setMode] = useState('drive'); const [avoidTolls, setAvoidTolls] = useState(false); const [routes, setRoutes] = useState<RoadRoute[]>([]); const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false); const [message, setMessage] = useState('');
  const requestRef = useRef<AbortController | null>(null);
  useEffect(() => () => requestRef.current?.abort(), []);
  useEffect(() => { if (origin) { setLatitude(String(origin.lat)); setLongitude(String(origin.lon)); } }, [origin]);
  async function calculate() {
    const lat = Number(latitude), lon = Number(longitude);
    if (!latitude.trim() || !longitude.trim() || !Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lon) || Math.abs(lon) > 180) { setMessage('Enter a valid starting point or use your current location.'); return; }
    requestRef.current?.abort(); const controller = new AbortController(); requestRef.current = controller;
    setBusy(true); setMessage(''); setRoutes([]);
    try {
      const response = await fetch('/api/map/routes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ origin: { lat, lon }, destination: { lat: destination.lat, lon: destination.lon }, mode, avoid: avoidTolls ? ['tolls'] : [], alternatives: true }), signal: AbortSignal.any([controller.signal, AbortSignal.timeout(18_000)]) });
      const data = await response.json(); if (!response.ok) throw Error(data.error || 'Directions are unavailable.');
      if (!Array.isArray(data.routes) || !data.routes.length) throw Error('No road route was returned.');
      setRoutes(data.routes); setActive(0); showRoute(data.routes[0]);
    } catch (error) { if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : 'Directions are unavailable.'); } finally { if (!controller.signal.aborted) setBusy(false); }
  }
  const selected = routes[active];
  return <Dialog title={`Directions to ${destination.name || 'selected location'}`} close={close}><div className="bz16-map-directions">
    <p>Choose a starting point. Routes use the connected road graph; precise location is requested only when you press My location.</p>
    <div className="bz16-map-coordinate-row"><Field label="Starting latitude"><input type="number" step="any" min="-90" max="90" value={latitude} onChange={event => setLatitude(event.target.value)} /></Field><Field label="Starting longitude"><input type="number" step="any" min="-180" max="180" value={longitude} onChange={event => setLongitude(event.target.value)} /></Field></div>
    <div className="bf-actions"><button onClick={locate}>My location</button><label>Travel mode <select aria-label="Travel mode" value={mode} onChange={event => setMode(event.target.value)}><option value="drive">Driving</option><option value="walk">Walking</option><option value="cycle">Cycling</option></select></label><label><input type="checkbox" checked={avoidTolls} onChange={event => setAvoidTolls(event.target.checked)} /> Avoid tolls</label><button className="primary" disabled={busy} onClick={() => void calculate()}>{busy ? 'Finding routes…' : 'Find routes'}</button></div>
    <Notice error>{message}</Notice>
    {routes.length > 0 && <><div className="bz16-map-route-options" aria-label="Route alternatives">{routes.map((route, index) => <button key={route.id} aria-pressed={index === active} onClick={() => { setActive(index); showRoute(route); }}><strong>{Math.ceil(route.durationSeconds / 60)} min</strong><span>{(route.distanceMeters / 1000).toFixed(1)} km{index ? ' · Alternative' : ''}</span></button>)}</div><ol className="bz16-map-maneuvers">{selected.maneuvers.map((step, index) => <li key={index}><strong>{step.instruction}</strong><small>{step.distanceMeters < 1000 ? `${step.distanceMeters} m` : `${(step.distanceMeters / 1000).toFixed(1)} km`}</small></li>)}</ol><p>{selected.provenance.attribution} · Graph {selected.provenance.graphVersion}. Times do not include live traffic. Active turn-by-turn navigation is not connected.</p></>}
    <a href={`https://www.openstreetmap.org/directions?from=${encodeURIComponent(latitude && longitude ? `${latitude},${longitude}` : '')}&to=${encodeURIComponent(`${destination.lat},${destination.lon}`)}`} target="_blank" rel="noopener noreferrer">Open external route planner ↗</a>
  </div></Dialog>;
}
