'use client';

import {useState,type CSSProperties} from 'react';
import type { Point, Quote } from './model';
import { className, money } from './model';
import { Button, Icon, Notice } from './ui';

export type DriverOfferDetails = {
  id: string;
  expiresAt: string;
  pickup: Point;
  dropoff: Point;
  pickupDistanceMeters: number;
  pickupEtaSeconds: number;
  pricing: Quote;
};

export default function DriverOffer({ offer, now, pending, busy, onRespond }: {
  offer: DriverOfferDetails;
  now: number;
  pending: 'accept' | 'decline' | null;
  busy: boolean;
  onRespond: (action: 'accept' | 'decline') => void;
}) {
  const seconds = Math.max(0, Math.ceil((Date.parse(offer.expiresAt) - now) / 1000));
  const [initialSeconds]=useState(()=>Math.max(1,seconds));
  const progress=Math.min(1,seconds/initialSeconds);
  const { pricing } = offer;
  const commission = typeof pricing.platformFeeBps === 'number' ? pricing.platformFeeBps / 100 : null;
  const disabled = busy || seconds === 0;

  return <section className="dd-offer" aria-label="Ride request" aria-busy={Boolean(pending)}>
    <div className="dd-offer-header">
      <div><span className="dd-eyebrow">{className(pricing.rideClass)}</span><h2>New ride request</h2></div>
      <span className="dd-timer" data-urgent={seconds <= 8}><span className="drive-offer-clock" aria-hidden="true" style={{'--drive-offer-time':progress} as CSSProperties}><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" pathLength="1"/><circle cx="12" cy="12" r="9" pathLength="1"/></svg></span>{seconds > 0 ? seconds + ' s left' : 'Expired'}</span>
    </div>
    <div className="dd-offer-estimate"><strong>{money(pricing.driverEarningsMinor, pricing.currency)}</strong> <small>Estimated earnings</small></div>
    <ol className="dd-offer-stops">
      <li><Icon name="pin"/><div><small>Pickup · {Math.ceil(offer.pickupEtaSeconds / 60)} min · {(offer.pickupDistanceMeters / 1000).toFixed(1)} km away</small><strong>{offer.pickup.label}</strong></div></li>
      <li><Icon name="navigation"/><div><small>Drop-off · {(pricing.distanceMeters / 1000).toFixed(1)} km · {Math.ceil(pricing.durationSeconds / 60)} min trip</small><strong>{offer.dropoff.label}</strong></div></li>
    </ol>
    <details className="dd-offer-fare">
      <summary>Fare details</summary>
      <p className="dd-caption">Trip fare {money(pricing.totalMinor, pricing.currency)}{commission !== null && <> · {commission}% Bazaara commission on completion</>}</p>
    </details>
    {seconds === 0 && !pending && <Notice>This request expired. Waiting for the next offer.</Notice>}
    <div className="dd-offer-actions">
      <Button secondary busy={pending==='decline'} disabled={disabled} onClick={() => onRespond('decline')}>{pending === 'decline' ? 'Declining…' : 'Decline'}</Button>
      <Button busy={pending === 'accept'} disabled={disabled} onClick={() => onRespond('accept')}>{pending === 'accept' ? 'Accepting…' : 'Accept ride'}</Button>
    </div>
  </section>;
}
