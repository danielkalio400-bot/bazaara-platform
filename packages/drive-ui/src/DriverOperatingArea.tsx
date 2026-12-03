'use client';

import { useEffect, useRef, useState } from 'react';
import { api, errorText, locate } from './client';
import DriveMap from './Map';
import type { Point } from './model';

export type OperatingArea = {
  label: string;
  coordinates: Omit<Point, 'label'> | null;
};

export default function DriverOperatingArea({ area, change, disabled }: {
  area: OperatingArea;
  change: (area: OperatingArea) => void;
  disabled: boolean;
}) {
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<Point[]>([]);
  const [status, setStatus] = useState('');
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [resolving, setResolving] = useState(false);
  const selection = useRef(0);
  useEffect(() => () => { selection.current++; }, []);

  useEffect(() => {
    if (query.trim().length < 3 || disabled) return;
    let current = true;
    const timer = setTimeout(() => {
      setSearching(true);
      void api<{ places: Point[] }>('/v1/drive/places?q=' + encodeURIComponent(query.trim()))
        .then(({ places }) => {
          if (!current) return;
          setMatches(places);
          setStatus(places.length ? '' : 'No addresses matched. You can enter an area below.');
        })
        .catch(cause => { if (current) setStatus(errorText(cause)); })
        .finally(() => { if (current) setSearching(false); });
    }, 350);
    return () => { current = false; clearTimeout(timer); };
  }, [query, disabled]);

  function choose(point: Point, label: string) {
    selection.current++;
    change({ label, coordinates: { latitude: point.latitude, longitude: point.longitude } });
    setQuery('');
    setMatches([]);
    setSearching(false);
    setResolving(false);
    setStatus('');
  }

  async function findAddress(point: Point) {
    choose(point, '');
    const request = selection.current;
    setResolving(true);
    try {
      const { label } = await api<{ label: string }>('/v1/drive/driver/verification/operating-area/lookup', 'POST', {
        latitude: point.latitude, longitude: point.longitude,
      });
      if (selection.current === request) choose(point, label);
    } catch {
      if (selection.current === request) setStatus('Location pinned. Enter the neighbourhood or address to confirm it.');
    } finally {
      if (selection.current === request) setResolving(false);
    }
  }

  async function currentLocation() {
    setLocating(true);
    const request = ++selection.current;
    try {
      const point = await locate();
      if (selection.current === request) void findAddress(point);
    } catch (cause) {
      if (selection.current === request) setStatus(errorText(cause));
    } finally {
      setLocating(false);
    }
  }

  return <fieldset disabled={disabled || locating}>
    <legend>Operating area</legend>
    <p>Choose the neighbourhood or address where you plan to drive.</p>
    <button type="button" className="dv-secondary" onClick={() => void currentLocation()}>Use current location</button>
    <label>Search addresses<input value={query} maxLength={160} autoComplete="off" onChange={event => {
      setQuery(event.target.value);
      setMatches([]);
      setSearching(false);
      setStatus('');
    }}/></label>
    <div role="status">{locating ? 'Finding your location…' : resolving ? 'Looking up the pinned area…' : searching ? 'Searching addresses…' : status}</div>
    {matches.length > 0 && <ul className="dv-place-results">
      {matches.map(place => {
        const label = place.label.split(',').map(part => part.trim()).filter(part => part && !/^\d{5,6}$/.test(part)).join(', ');
        return <li key={place.label + place.latitude + place.longitude}>
          <button type="button" className="dv-secondary" onClick={() => choose(place, label)}>{label}</button>
        </li>;
      })}
    </ul>}
    {!disabled && <div className="dv-area-map">
      <DriveMap pickup={area.coordinates ? { ...area.coordinates, label: 'Operating area pin' } : null}
        showFitControl={false} draggablePickup onPin={point => { if (!locating) void findAddress(point); }}/>
    </div>}
    <label>Neighbourhood or street address<input value={area.label} maxLength={240} required
      onChange={event => {
        selection.current++;
        setResolving(false);
        change({ ...area, label: event.target.value });
      }}/></label>
  </fieldset>;
}
