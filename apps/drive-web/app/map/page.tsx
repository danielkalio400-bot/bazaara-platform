"use client";
import { useEffect, useState } from 'react';
import RoadMap from '../components/RoadMap';
type Point = { latitude: number; longitude: number };
type State = { pickup: Point; dropoff?: Point; driver?: Point; route?: { type: 'LineString'; coordinates: [number, number][] } };
function point(value: unknown): value is Point {
  const p = value as Point | null;
  return Boolean(p && Number.isFinite(p.latitude) && Number.isFinite(p.longitude) && Math.abs(p.latitude) <= 90 && Math.abs(p.longitude) <= 180);
}
function bridge(message: object) {
  (window as Window & { ReactNativeWebView?: { postMessage: (value: string) => void } }).ReactNativeWebView?.postMessage(JSON.stringify(message));
}
export default function MobileMap() {
  const [state, setState] = useState<State | null>(null);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      try {
        if (event.origin && !['null', window.location.origin].includes(event.origin)) return;
        const data = JSON.parse(String(event.data));
        if (data.type !== 'drive-map-state' || !point(data.pickup)) return;
        const coordinates = data.route?.coordinates;
        const route = Array.isArray(coordinates) && coordinates.length >= 2 && coordinates.length <= 10000 && coordinates.every(p => Array.isArray(p) && p.length === 2 && point({ longitude: p[0], latitude: p[1] })) ? { type: 'LineString' as const, coordinates: coordinates as [number, number][] } : undefined;
        setState({ pickup: data.pickup, dropoff: point(data.dropoff) ? data.dropoff : undefined, driver: point(data.driver) ? data.driver : undefined, route });
      } catch { /* Invalid bridge data cannot move a confirmed pin or create a quote. */ }
    };
    window.addEventListener('message', receive); document.addEventListener('message', receive as EventListener);
    bridge({ type: 'drive-map-ready' });
    return () => { window.removeEventListener('message', receive); document.removeEventListener('message', receive as EventListener); };
  }, []);
  return <main className="drive-embedded-map">{state?<RoadMap pickup={state.pickup} dropoff={state.dropoff} driver={state.driver} route={state.route} onPin={p => bridge({ type: 'drive-map-pin', ...p })} />:<p>Waiting for a selected trip location.</p>}<a className="drive-map-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a></main>;
}
