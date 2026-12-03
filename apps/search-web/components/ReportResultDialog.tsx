'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import SearchDialog from './SearchDialog';
import '../app/search-production-v15.css';

type ReportReason = 'inaccurate' | 'unsafe' | 'spam' | 'broken' | 'outdated' | 'copyright' | 'privacy';
const REASONS: { value: ReportReason; label: string }[] = [
  { value: 'inaccurate', label: 'Inaccurate information' }, { value: 'unsafe', label: 'Unsafe content' },
  { value: 'spam', label: 'Spam or misleading content' }, { value: 'broken', label: 'Broken link' },
  { value: 'outdated', label: 'Outdated information' }, { value: 'copyright', label: 'Copyright concern' },
  { value: 'privacy', label: 'Privacy concern' },
];
function reportUrl(value: string): string | null {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || value.length > 2048) return null;
    if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return null;
    if (/^(?:0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|224\.|255\.)/.test(host)) return null;
    if (/^(?:::|::1$|f[cd][0-9a-f]{2}:|fe[89ab][0-9a-f]:|ff[0-9a-f]{2}:|::ffff:)/i.test(host)) return null;
    return host.includes('.') || host.includes(':') ? url.href : null;
  } catch { return null; }
}

export default function ReportResultDialog({ open, result, onClose }: {
  open: boolean; result: { url: string; title: string } | null; onClose: () => void;
}) {
  const [reason, setReason] = useState<ReportReason | ''>('');
  const [detail, setDetail] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [reference, setReference] = useState('');
  const controller = useRef<AbortController | null>(null);
  const baseId = useId();
  const normalizedUrl = result ? reportUrl(result.url) : null;
  useEffect(() => {
    controller.current?.abort(); setReason(''); setDetail(''); setSending(false); setError(''); setReference('');
    return () => controller.current?.abort();
  }, [open, result?.url]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending || !result || !normalizedUrl) { if (!normalizedUrl) setError('This result does not have a valid public website URL.'); return; }
    if (!REASONS.some(item => item.value === reason)) { setError('Choose an issue to report.'); return; }
    const task = new AbortController(); controller.current?.abort(); controller.current = task;
    setSending(true); setError('');
    try {
      const response = await fetch('/api/report', { method: 'POST', signal: task.signal, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: normalizedUrl, reason, detail: detail.trim().slice(0, 2000) }) });
      const raw: unknown = await response.json();
      if (task.signal.aborted) return;
      const body = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
      if (!response.ok || body.status !== 'received' || typeof body.reportId !== 'string' || !/^[a-zA-Z0-9_-]{8,100}$/.test(body.reportId)) {
        setError(response.status === 429 ? 'Too many reports were sent recently. Please wait before trying again.' : 'Your report could not be confirmed. Please try again.'); return;
      }
      setReference(body.reportId);
    } catch { if (!task.signal.aborted) setError('Could not send your report. Check the connection and try again.'); }
    finally { if (!task.signal.aborted) setSending(false); }
  }
  return <SearchDialog open={open && !!result} title="Report a result" eyebrow="SEARCH FEEDBACK" onClose={onClose}>
    {reference ? <div className="bz15-report-success" role="status"><h3>Report received</h3><p>Your report is saved for review. This confirmation does not mean the result has been changed or removed.</p><p>Reference: <code>{reference}</code></p><button type="button" onClick={onClose}>Done</button></div> : <form className="bz15-report-form" onSubmit={submit}>
      <div className="bz15-report-source"><strong>{result?.title.slice(0, 250)}</strong><span>{normalizedUrl || 'Invalid result URL'}</span></div>
      <p>This sends the result URL, your selected issue and your note to Bazaara for review.</p>
      <label htmlFor={`${baseId}-reason`}>What is the issue?<select id={`${baseId}-reason`} value={reason} required disabled={sending} onChange={event => { setReason(event.target.value as ReportReason | ''); setError(''); }}><option value="">Choose an issue</option>{REASONS.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
      <label htmlFor={`${baseId}-detail`}>Additional details <span>(optional)</span><textarea id={`${baseId}-detail`} value={detail} maxLength={2000} rows={4} disabled={sending} onChange={event => setDetail(event.target.value)} placeholder="Describe the problem with this result." aria-describedby={`${baseId}-length`}/></label>
      <small id={`${baseId}-length`} className="bz15-report-count">{detail.length} / 2,000 characters</small>
      {!normalizedUrl && <p className="bz15-filter-error" role="alert">This result does not have a valid public website URL.</p>}
      {error && <p className="bz15-filter-error" role="alert">{error}</p>}
      <div className="bz15-report-actions"><button type="button" onClick={onClose}>Cancel</button><button type="submit" disabled={sending || !normalizedUrl || !reason}>{sending ? 'Sending…' : error ? 'Try sending again' : 'Send report'}</button></div>
    </form>}
  </SearchDialog>;
}
