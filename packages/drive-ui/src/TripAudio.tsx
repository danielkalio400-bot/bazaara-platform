'use client';

import { useState } from 'react';
import { useSyncEffect, useSyncGuard } from '../../platform-sync/src/react';
import { api, driveSyncOptions, errorText, isNative, nativeCall } from './client';
import { Button, Modal, Notice } from './ui';
import type { Role } from './model';

type Active = { ride: { id: string; startedAt: string } | null; consented: boolean; otherConsented?: boolean; noticeVersion: string };
type Recording = { recording: boolean; status: string; rideId: string | null };

export default function TripAudio({ role }: { role: Role }) {
  const guard = useSyncGuard();
  const [active, setActive] = useState<Active | null>(null);
  const [recording, setRecording] = useState<Recording | null>(null);
  const [showNotice, setShowNotice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useSyncEffect(() => {
    const current = guard();
    let stopped = false;
    let running = false;
    async function poll() {
      if (stopped || running) return;
      running = true;
      try {
        const value = await api<Active>('/v1/drive/safety-audio/active?role=' + role);
        if (!stopped && current()) setActive(value);
        if (isNative() && value.ride) {
          const status = await nativeCall<Recording>('tripAudioStatus');
          if (!stopped && current()) setRecording(status);
        }
      } catch (cause) {
        if (!stopped && current()) setError(errorText(cause));
      } finally { running = false; }
    }
    void poll();
    const timer = window.setInterval(() => void poll(), 4000);
    return () => { stopped = true; window.clearInterval(timer); };
  }, [role], ['account', 'drive.rides', 'drive.verification', 'notifications'], {
    ...driveSyncOptions(),
    onAccessLost: () => { guard(); setActive(null); setRecording(null); setShowNotice(false); },
  });

  if (!active?.ride) return null;
  const rideId = active.ride.id;
  const started = recording?.recording && recording.rideId === rideId;
  const copy = !isNative() ? 'Trip safety audio is available in the phone app.'
    : started ? 'Recording trip safety audio'
      : !active.consented ? 'Review the trip audio notice to give consent.'
        : !active.otherConsented ? 'Waiting for both participants to agree.'
          : recording?.status ?? 'Not recording';

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await action(); }
    catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  }
  async function start() {
    const permission = await nativeCall<{ granted?: boolean; status: string }>('permissionRequest', { permission: 'microphone' });
    if (!permission.granted && permission.status !== 'granted') throw Error('Allow microphone access in Permissions to record this trip.');
    await nativeCall('tripAudioStart', { rideId });
    setRecording({ recording: true, rideId, status: 'Recording trip safety audio' });
  }
  async function stop() {
    await nativeCall('tripAudioStop');
    setRecording({ recording: false, rideId: null, status: 'Recording stopped.' });
  }

  return <>
    <div className={'dx-recording-indicator' + (started ? '' : ' error')} role="status">
      {copy}{error && ' · ' + error}
      {isNative() && <button type="button" className="d-text-button" style={{ color: 'inherit', marginInlineStart: 10 }}
        disabled={busy} onClick={() => started ? void run(stop) : setShowNotice(true)}>
        {started ? 'Stop recording' : 'Trip audio options'}
      </button>}
    </div>
    {showNotice && <Modal title="Trip safety audio" onClose={() => setShowNotice(false)}>
      <p>Both participants must agree. Tell everyone in the vehicle before you start recording. Drive shows when the microphone is recording.</p>
      <p>Authorized reviewers can play encrypted trip audio with a recorded reason. Uploaded recordings expire after seven days.</p>
      {error && <Notice error>{error}</Notice>}
      {!active.consented ? <Button disabled={busy} onClick={() => void run(async () => {
        await api('/v1/drive/safety-audio/consent', 'POST', { role, noticeVersion: active.noticeVersion, accept: true, notifyPassengers: true });
        setShowNotice(false);
      })}>Agree to the recording notice</Button>
        : <Button disabled={busy || !active.otherConsented || Boolean(started)} onClick={() => void run(async () => {
          await start();
          setShowNotice(false);
        })}>Start recording this trip</Button>}
      <Button secondary onClick={() => setShowNotice(false)}>Close</Button>
    </Modal>}
  </>;
}
