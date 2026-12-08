'use client';

import {DriveSkeleton} from './DriveSkeleton';
import { useCallback, useEffect, useRef, useState } from 'react';
import { EVIDENCE_LABELS, type VerificationKind } from '@bazaara/contracts';
import { api, DriveError, errorText } from './client';
import { AccountHeader } from './account-ui';
import { Button, Icon, Notice } from './ui';
import { useProgramLoad } from './AccountPrograms';
import { openAccountProfile } from './account-data';

const path = '/v1/drive/driver/verification/vault';
const idleMs = 90_000;
type Grant = { token: string; expiresAt: string };
type Document = { id: string; kind: VerificationKind; expiresAt: string | null; status: string };
type Preview = { item: Document; url: string; contentType: string };
const label = (item: Document) => EVIDENCE_LABELS[item.kind] ?? item.kind;
const expiry = (item: Document) => item.expiresAt && new Date(item.expiresAt).toLocaleDateString(undefined, { dateStyle: 'medium', timeZone: 'UTC' });

export default function DocumentVault({ reason, onExit, onSupport, onRenew }: {
  reason?: string;
  onExit: () => void;
  onSupport: () => void;
  onRenew: () => void;
}) {
  const status = useProgramLoad<{ enrolled: boolean; configured: boolean }>(path);
  const [pin, setPin] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [grant, setGrant] = useState<Grant | null>(null);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [roadside, setRoadside] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const currentGrant = useRef<Grant | null>(null);
  const generation = useRef(0);
  const revoke = (value: Grant) => { void api(path + '/lock', 'POST', { token: value.token }).catch(() => undefined); };
  const lock = useCallback(() => {
    generation.current++;
    if (currentGrant.current) revoke(currentGrant.current);
    currentGrant.current = null;
    setGrant(null);
    setDocuments([]);
    setPreview(null);
    setRoadside(false);
    setPin('');
    setConfirmation('');
    setBusy(false);
  }, []);

  useEffect(() => {
    const visibility = () => { if (document.visibilityState !== 'visible') lock(); };
    const appVisibility = (event: Event) => { if ((event as CustomEvent<{ active: boolean }>).detail?.active === false) lock(); };
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', lock);
    window.addEventListener('bazaara-drive:audio-visibility', appVisibility);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', lock);
      window.removeEventListener('bazaara-drive:audio-visibility', appVisibility);
      generation.current++;
      if (currentGrant.current) revoke(currentGrant.current);
      currentGrant.current = null;
    };
  }, [lock]);

  useEffect(() => {
    if (!grant) return;
    let idle = setTimeout(lock, idleMs);
    const renewIdle = () => { clearTimeout(idle); idle = setTimeout(lock, idleMs); };
    const absolute = setTimeout(lock, Math.max(0, Date.parse(grant.expiresAt) - Date.now()));
    window.addEventListener('pointerdown', renewIdle);
    window.addEventListener('keydown', renewIdle);
    return () => {
      clearTimeout(idle);
      clearTimeout(absolute);
      window.removeEventListener('pointerdown', renewIdle);
      window.removeEventListener('keydown', renewIdle);
    };
  }, [grant, lock]);

  useEffect(() => {
    if (preview) return () => URL.revokeObjectURL(preview.url);
  }, [preview]);

  const setup = status.data?.enrolled === false;
  async function submit() {
    if (busy || !/^\d{6}$/.test(pin)) return;
    if (setup && pin !== confirmation) { setError('The two passcodes must match.'); return; }
    const active = ++generation.current;
    setBusy(true);
    setError('');
    try {
      if (setup) {
        await api(path + '/setup', 'POST', { pin });
        status.reload();
      }
      const next = await api<Grant>(path + '/unlock', 'POST', { pin });
      if (generation.current !== active) { revoke(next); return; }
      currentGrant.current = next;
      try {
        const result = await api<{ documents: Document[] }>(path + '/documents', 'POST', { token: next.token });
        if (generation.current !== active) return;
        setDocuments(result.documents);
        setGrant(next);
      } catch (cause) {
        if (currentGrant.current === next) { revoke(next); currentGrant.current = null; }
        throw cause;
      }
    } catch (cause) {
      if (generation.current === active) setError(errorText(cause));
    } finally {
      if (generation.current === active) { setBusy(false); setPin(''); setConfirmation(''); }
    }
  }

  async function open(item: Document) {
    if (!grant || busy) return;
    const active = generation.current;
    setBusy(true);
    setError('');
    try {
      const file = await api<{ contentType: string; data: string }>(path + '/document', 'POST', { token: grant.token, id: item.id });
      if (generation.current !== active) return;
      if (!['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(file.contentType)) throw Error('Unsupported document format.');
      const bytes = Uint8Array.from(atob(file.data), char => char.charCodeAt(0));
      setPreview({ item, contentType: file.contentType, url: URL.createObjectURL(new Blob([bytes], { type: file.contentType })) });
    } catch (cause) {
      if (generation.current !== active) return;
      if (cause instanceof DriveError && cause.status === 403) lock();
      setError(errorText(cause));
    } finally {
      if (generation.current === active) setBusy(false);
    }
  }

  return <section className="da-page da-document-vault">
    <AccountHeader title={roadside ? 'Roadside inspection' : 'My Documents'} onBack={() => {
      if (roadside) lock();
      else if (preview) setPreview(null);
      else { lock(); onExit(); }
    }}/>
    <div className="da-body">
      {!roadside && !preview && <>{reason && <Notice>{reason}</Notice>}<Button secondary onClick={() => { lock(); onRenew(); }}>Review application or submit documents</Button></>}
      {error && <Notice error>{error}</Notice>}
      {status.error && <><Notice error>{status.error}</Notice><Button secondary onClick={status.reload}>Retry</Button></>}
      {status.loading && !status.data && <DriveSkeleton label="Checking My Documents"/>}
      {status.data && !status.data.configured && <Notice>My Documents is awaiting secure passcode configuration.</Notice>}
      {!grant && status.data?.configured && <form className="d-form da-vault-lock" onSubmit={event => { event.preventDefault(); void submit(); }}>
        <header className="da-vault-heading"><span><Icon name="lock"/></span><div><h2>My Documents</h2><p>Protected driver and vehicle records</p></div></header>
        <h3>{setup ? 'Create a vault passcode' : 'Enter your six-digit passcode'}</h3>
        <label>Six-digit passcode<input type="password" inputMode="numeric" maxLength={6} autoComplete={setup ? 'new-password' : 'off'}
          className="da-vault-pin" pattern="[0-9]{6}" required value={pin} onChange={event => setPin(event.target.value.replace(/\D/g, ''))}/></label>
        <div className="da-vault-digits" aria-hidden="true">{Array.from({length: 6}, (_, index) => <span key={index}>{pin[index] ? "•" : ""}</span>)}</div>
        {setup && <label>Confirm passcode<input type="password" inputMode="numeric" maxLength={6} autoComplete="new-password"
          pattern="[0-9]{6}" required value={confirmation} onChange={event => setConfirmation(event.target.value.replace(/\D/g, ''))}/></label>}
        <Button type="submit" disabled={busy}>{busy ? 'Checking…' : setup ? 'Save passcode and unlock' : 'Unlock'}</Button>
        {status.data.enrolled && <Button secondary disabled={busy}
          onClick={() => void openAccountProfile('/account/security').catch(cause => setError(errorText(cause)))}>Reset passcode in BazID</Button>}
      </form>}
      {grant && preview && <section className="da-vault-preview">
        <h2>{label(preview.item)}</h2>
        <p>{preview.item.status.replaceAll('_', ' ')}{expiry(preview.item) && ' · Expires ' + expiry(preview.item)}</p>
        {roadside && <p>Digital copy for inspection. Carry originals where required.</p>}
        {preview.contentType === 'application/pdf'
          ? <iframe title={label(preview.item)} src={preview.url + '#toolbar=0'} sandbox=""/>
          : <img alt={label(preview.item)} src={preview.url}/>}
        {roadside ? <Button onClick={lock}>End inspection and lock</Button>
          : preview.item.status !== 'SUPERSEDED' && <Button secondary onClick={() => setRoadside(true)}>Show for roadside inspection</Button>}
      </section>}
      {grant && !preview && <>
        <p>Choose the document you want to open. Digital copies may not replace originals.</p>
        {!documents.length && <Notice>No application documents are available yet.</Notice>}
        {documents.map(item => <Button key={item.id} secondary disabled={busy} onClick={() => void open(item)}>
          <span>{label(item)} · {item.status.replaceAll('_', ' ').toLowerCase()}{expiry(item) && ' · ' + expiry(item)}</span>
        </Button>)}
        <Button onClick={lock}>Lock My Documents</Button>
      </>}
      {!roadside && <Button secondary onClick={() => { lock(); onSupport(); }}>Report a roadside safety concern</Button>}
    </div>
  </section>;
}
