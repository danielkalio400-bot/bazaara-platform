import { CATALOG } from './catalog.mjs';

const WAITING = ['DRIVER_ARRIVED', 'WAITING'];
const ASSIGNED = ['DRIVER_ASSIGNED', 'DRIVER_ARRIVING'];
const SEARCHING = ['MATCHING', 'REQUESTED'];
const CANCELLED = ['CANCELLED', 'CUSTOMER_CANCELLED', 'DRIVER_CANCELLED', 'CUSTOMER_NO_SHOW', 'DRIVER_NO_SHOW'];
const terminal = status => status === 'COMPLETED' || CANCELLED.includes(status);
const timestamp = value => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? Date.parse(value) : NaN;
const destinationKey = value => value && Number.isFinite(value.latitude) && Number.isFinite(value.longitude) ? `${value.latitude},${value.longitude}` : '';
const distance = (a, b) => {
  const r = Math.PI / 180;
  const h = Math.sin((b.latitude - a.latitude) * r / 2) ** 2 + Math.cos(a.latitude * r) * Math.cos(b.latitude * r) * Math.sin((b.longitude - a.longitude) * r / 2) ** 2;
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
};
export function preciseNear(point, target, now, radius) {
  const recorded = timestamp(point?.recordedAt);
  return Boolean(point && target && !point.stale && !point.mocked && now - recorded >= -5000 && now - recorded <= 30000 &&
    Number.isFinite(point.accuracyMeters) && point.accuracyMeters >= 0 && point.accuracyMeters <= 20 &&
    [point.latitude, point.longitude, target.latitude, target.longitude].every(Number.isFinite) &&
    Math.abs(point.latitude) <= 90 && Math.abs(point.longitude) <= 180 && distance(point, target) <= radius);
}
export function waitingWindow(detail, now) {
  const ride = detail?.ride;
  if (!ride || !WAITING.includes(ride.status)) return null;
  const arrived = timestamp(ride.arrivedAt), notified = timestamp(ride.riderNotifiedAt);
  // Legacy quotes without a snapshot have the same five-minute fallback as quoteWaiting().
  const minutes = detail.pricing?.waiting?.freeMinutes ?? 5;
  if (!Number.isFinite(arrived) || !Number.isFinite(notified) || !Number.isSafeInteger(minutes) || minutes < 0) return null;
  const start = Math.max(arrived, notified);
  if (start > now + 5000) return null;
  return { start, minutes, elapsed: Math.max(0, now - start), remaining: start + minutes * 60000 - now };
}

// Pure event selection: API snapshots are the authority; clock/GPS never start or end a trip.
export function createTracker({ role, seen = [] } = {}) {
  if (!['RIDER', 'DRIVER'].includes(role)) throw new Error('Invalid announcement role.');
  const prefix = role.toLowerCase(), emitted = new Set(seen), previous = new Map();
  let latest = null, currentOffer = null;
  const add = (events, name, suffix, now, options = {}) => {
    const id = `${prefix}.${name}`, spec = CATALOG[id];
    const key = `${latest?.ride?.id ?? 'offer'}:${id}:${suffix ?? ''}`;
    if (!spec || emitted.has(key)) return;
    emitted.add(key);
    events.push({ ...spec, id, key, rideId: latest?.ride?.id ?? null, expiresAt: now + 30000, ...options });
  };
  function update({ detail = null, receipt = null, offer = null, point = null, now = Date.now(), settings = {}, historical = false, pinShown = false } = {}) {
    const events = [];
    currentOffer = offer;
    latest = historical ? null : detail;
    if (historical) return events;
    if (role === 'DRIVER' && !detail?.ride && offer?.id && timestamp(offer.expiresAt) > now && settings.rideRequests !== false) {
      add(events, 'new_request', offer.id, now, { offerId: offer.id, expiresAt: timestamp(offer.expiresAt) });
    }
    const ride = detail?.ride;
    if (!ride?.id) return events;
    const old = previous.get(ride.id), status = ride.status, changed = Boolean(old && old.status !== status);
    // Summaries stay in memory; persistence contains only event keys, never trip details.
    previous.set(ride.id, { status, driverId: ride.driverUserId, destination: destinationKey(detail.dropoff) });
    if (previous.size > 30) previous.delete(previous.keys().next().value);
    const active = !terminal(status), waiting = waitingWindow(detail, now);
    if (role === 'RIDER' && SEARCHING.includes(status)) {
      if (detail.matchingStatus === 'UNAVAILABLE') add(events, 'no_driver', '', now, { stages: SEARCHING });
      else if (old?.driverId) add(events, 'replacement_search', '', now, { stages: SEARCHING });
      else if (status === 'MATCHING' && (old || now - timestamp(ride.createdAt) < 60000)) add(events, 'searching', '', now, { stages: SEARCHING });
    }
    if (role === 'RIDER' && active && ride.driverUserId && old?.driverId && old.driverId !== ride.driverUserId) {
      add(events, 'driver_changed', ride.driverUserId, now, { driverId: ride.driverUserId, stages: [...ASSIGNED, ...WAITING] });
    } else if (role === 'RIDER' && ASSIGNED.includes(status) && ride.driverUserId) {
      add(events, 'driver_on_way', ride.driverUserId, now, { driverId: ride.driverUserId, stages: ASSIGNED });
    }
    if (role === 'DRIVER' && ASSIGNED.includes(status) && preciseNear(point, detail.pickup, now, 20))
      add(events, 'reached_pickup', '', now, { stages: ASSIGNED });
    if (waiting) {
      if (role === 'RIDER' && pinShown) add(events, 'pickup_pin', '', now, { stages: WAITING });
      if (waiting.remaining > 60000) {
        const name = role === 'DRIVER' ? 'at_pickup' : waiting.elapsed <= 15000 && [5, 7].includes(waiting.minutes) ? `arrived_${waiting.minutes}` : 'arrived';
        // All arrival variants share a key, so elapsed time cannot announce arrival again.
        const arrivalKey = `${ride.id}:${prefix}.arrival:${waiting.start}`;
        if (!emitted.has(arrivalKey)) {
          emitted.add(arrivalKey);
          add(events, name, waiting.start, now, { key: arrivalKey, stages: WAITING, waitingStart: waiting.start,
            expiresAt: Math.min(now + 30000, waiting.start + waiting.minutes * 60000 - 60000, name.match(/arrived_[57]$/) ? waiting.start + 15000 : Infinity) });
        }
      }
      if (settings.waitingAlerts !== false) {
        if (waiting.remaining > 0 && waiting.remaining <= 60000)
          add(events, 'one_minute', waiting.start, now, { stages: WAITING, waitingStart: waiting.start, expiresAt: now + waiting.remaining });
        if (waiting.remaining <= 0) {
          const authorized = Math.max(Number(ride.waitingReservedMinor) || 0, Number(detail.waitingAuthorizedMinor) || 0) > 0;
          add(events, authorized ? 'waiting_charges' : 'waiting_authorization', waiting.start, now,
            { stages: WAITING, waitingStart: waiting.start, authorized });
        }
      }
    }
    if (status === 'IN_PROGRESS') {
      if (changed) add(events, 'trip_started', '', now, { stages: ['IN_PROGRESS'] });
      if (role === 'DRIVER' && old?.destination && old.destination !== destinationKey(detail.dropoff))
        add(events, 'destination_changed', destinationKey(detail.dropoff), now, { stages: ['IN_PROGRESS'] });
      if (preciseNear(point, detail.dropoff, now, role === 'RIDER' ? 200 : 20)) {
        if (role === 'RIDER' && old?.status === 'IN_PROGRESS') add(events, 'approaching_destination', '', now, { stages: ['IN_PROGRESS'] });
        if (preciseNear(point, detail.dropoff, now, 20)) add(events, 'completion_pin', '', now, { stages: ['IN_PROGRESS'] });
      }
    }
    if (changed && !terminal(old.status) && status === 'COMPLETED')
      add(events, 'trip_completed', '', now, { stages: ['COMPLETED'] });
    if (changed && !terminal(old.status) && CANCELLED.includes(status)) {
      const kind = String(ride.cancellationKind ?? status);
      const name = role === 'RIDER' && /DRIVER_CANCEL/.test(kind) ? 'driver_cancelled' : role === 'DRIVER' && /CUSTOMER_CANCEL|RIDER_CANCEL/.test(kind) ? 'rider_cancelled' : 'ride_cancelled';
      add(events, name, '', now, { stages: CANCELLED });
    }
    // A completed status alone never means money has settled. Historical receipts remain quiet.
    if (role === 'DRIVER' && old && (old.status !== 'COMPLETED' || emitted.has(`${ride.id}:driver.trip_completed:`)) &&
        status === 'COMPLETED' && settings.earningsUpdates !== false && receipt?.ride?.id === ride.id &&
        receipt.fare?.status === 'SETTLED' && receipt.ride.fareFundingStatus === 'SETTLED' && receipt.ride.settledAt)
      add(events, 'payment_received', '', now, { stages: ['COMPLETED'] });
    return events;
  }
  function relevant(event, now = Date.now()) {
    if (now >= event.expiresAt) return false;
    if (event.offerId) return !latest?.ride && currentOffer?.id === event.offerId && timestamp(currentOffer.expiresAt) > now;
    if (!event.rideId) return true;
    // Confirmed terminal updates survive the UI clearing its active ride immediately.
    if (!latest?.ride && event.stages?.some(terminal) && event.stages.includes(previous.get(event.rideId)?.status)) return true;
    if (latest?.ride?.id !== event.rideId || event.stages && !event.stages.includes(latest.ride.status)) return false;
    if (event.driverId && latest.ride.driverUserId !== event.driverId) return false;
    if (event.id === 'rider.no_driver' && latest.matchingStatus !== 'UNAVAILABLE') return false;
    if (event.waitingStart) {
      const current = waitingWindow(latest, now);
      if (!current || current.start !== event.waitingStart) return false;
      if (event.id.endsWith('one_minute') && (current.remaining <= 0 || current.remaining > 60000)) return false;
      if (event.id.endsWith('waiting_charges') && !(Number(latest.ride.waitingReservedMinor) > 0 || Number(latest.waitingAuthorizedMinor) > 0)) return false;
    }
    return true;
  }
  return { update, relevant };
}

// One audio owner for clips, speech and navigation. Urgent events can interrupt navigation.
export class AnnouncementQueue {
  constructor(play, { now = Date.now, onError = () => {} } = {}) {
    this.play = play; this.now = now; this.onError = onError;
    this.pending = []; this.keys = new Set(); this.enabled = false; this.active = null; this.running = false;
    this.idleWaiters = [];
  }
  enqueue(event) {
    if (this.keys.has(event.key)) return;
    this.keys.add(event.key);
    this.pending.push(event);
    this.pending.sort((a, b) => b.priority - a.priority);
    if (this.pending.length > 10) this.pending.pop();
    if(this.active?.event.category==='seasonal'&&event.category!=='seasonal')this.active.abort.abort();
    if (this.active && (event.priority >= 90 && this.active.event.priority < 90 || this.active.event.navigation && !event.navigation)) this.active.abort.abort();
    void this.pump();
  }
  setEnabled(enabled) {
    this.enabled = enabled;
    if (!enabled) this.active?.abort.abort();
    else void this.pump();
  }
  revalidate() {
    for(const e of this.pending)if(e.category==='seasonal'&&(e.expiresAt<=this.now()||e.valid&&!e.valid()))this.keys.delete(e.key);
    this.pending = this.pending.filter(event => event.expiresAt > this.now() && (!event.valid || event.valid()));
    if (this.active?.event.valid && !this.active.event.valid()) this.active.abort.abort();
    this.finishIdle();
  }
  clear() { this.pending.length = 0; this.active?.abort.abort(); this.finishIdle(); }
  finishIdle() { if (!this.running && !this.pending.length) this.idleWaiters.splice(0).forEach(resolve => resolve()); }
  whenIdle() { return !this.running && !this.pending.length ? Promise.resolve() : new Promise(resolve => this.idleWaiters.push(resolve)); }
  async pump() {
    if (this.running || !this.enabled) return;
    this.running = true;
    try {
      while (this.enabled && this.pending.length) {
        const event = this.pending.shift();
        if (event.expiresAt <= this.now() || event.valid && !event.valid()){if(event.category==='seasonal')this.keys.delete(event.key);continue;}
        const abort = new AbortController(); this.active = { event, abort };
        try { const played=await this.play(event,abort.signal);if(event.category==='seasonal'&&(!played||abort.signal.aborted))this.keys.delete(event.key); }
        catch(error){if(event.category==='seasonal')this.keys.delete(event.key);if(!abort.signal.aborted)this.onError(error);}
        finally { this.active = null; }
      }
    } finally { this.running = false; this.finishIdle(); }
  }
}
