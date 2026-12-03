'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import '../app/search-input-tools-v11.css';
import SearchLensIcon from './SearchLensIcon';

const ACCEPT = '.txt,.md,.csv,.json,text/plain,text/markdown,text/csv,application/json';
const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

type ToolsProps = {
  open: boolean;
  onClose: () => void;
  onLens: () => void;
  onInsert: (text: string) => void;
  aiStudioHref?: string;
};

function ToolIcon({ children }: { children: ReactNode }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
}

const arrow = <ToolIcon><path d="M5 12h14m-5-5 5 5-5 5"/></ToolIcon>;

export default function SearchInputTools({ open, onClose, onLens, onInsert, aiStudioHref }: ToolsProps) {
  const [file, setFile] = useState<{ name: string; sample: string } | null>(null);
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const dialog = useRef<HTMLElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const close = useRef(onClose);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => { close.current = onClose; }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.current?.querySelector<HTMLElement>('[data-tools-initial-focus]')?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close.current();
        return;
      }
      if (event.key !== 'Tab' || !dialog.current) return;
      const elements = Array.from(dialog.current.querySelectorAll<HTMLElement>(FOCUSABLE))
        .filter(element => element.tabIndex >= 0 && element.getClientRects().length > 0);
      const first = elements[0];
      const last = elements[elements.length - 1];
      if (!first || !last) {
        event.preventDefault();
        dialog.current.focus();
        return;
      }
      if (!dialog.current.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
    };
  }, [open]);

  async function read(selected: File | undefined) {
    if (!selected) return;
    setError('');
    setFile(null);
    const extension = selected.name.split('.').pop()?.toLowerCase();
    if (!['txt', 'md', 'csv', 'json'].includes(extension || '')) {
      setError('Choose a TXT, Markdown, CSV or JSON file.');
      return;
    }
    if (selected.size > 1024 * 1024) {
      setError('Choose a text file of 1 MB or less.');
      return;
    }
    setReading(true);
    try {
      const text = (await selected.text()).replace(/\s+/g, ' ').trim();
      if (!text) {
        setError('This file has no readable text.');
        return;
      }
      setFile({ name: selected.name.slice(0, 100), sample: text.slice(0, 200) });
    } catch {
      setError('The file could not be read. Please try another file.');
    } finally {
      setReading(false);
    }
  }

  if (!open) return null;

  return <div className="bz11-tools-overlay" onMouseDown={event => { if (event.currentTarget === event.target) onClose(); }}>
    <section className="bz11-tools-dialog" ref={dialog} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={descriptionId} tabIndex={-1}>
      <header className="bz11-tools-header">
        <div>
          <span className="bz11-tools-eyebrow">BAZAARA SEARCH</span>
          <h2 id={titleId}>Add to your search</h2>
          <p id={descriptionId}>Start with a picture, a file, or a fresh idea.</p>
        </div>
        <button className="bz11-tools-close" type="button" onClick={onClose} aria-label="Close add menu" data-tools-initial-focus>
          <ToolIcon><path d="m6 6 12 12M18 6 6 18"/></ToolIcon>
        </button>
      </header>

      <div className="bz11-tools-actions">
        <button className="bz11-tools-action" type="button" onClick={() => { onClose(); onLens(); }}>
          <span className="bz11-tools-icon bz11-tools-icon-lens"><SearchLensIcon size={26}/></span>
          <span className="bz11-tools-action-copy"><strong>Search a picture</strong><span>Explore an image with BazLens</span></span>
          <span className="bz11-tools-arrow">{arrow}</span>
        </button>
        <button className="bz11-tools-action" type="button" disabled={reading} onClick={() => input.current?.click()}>
          <span className="bz11-tools-icon bz11-tools-icon-file"><ToolIcon><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-6-6Zm0 0v6h6M8 13h8m-8 4h5"/></ToolIcon></span>
          <span className="bz11-tools-action-copy"><strong>{reading ? 'Reading your file…' : 'Add a text file'}</strong><span>TXT, Markdown, CSV or JSON · up to 1 MB</span></span>
          <span className="bz11-tools-arrow">{arrow}</span>
        </button>
        {aiStudioHref && <a className="bz11-tools-action" href={aiStudioHref} target="_blank" rel="noopener noreferrer">
          <span className="bz11-tools-icon bz11-tools-icon-ai"><ToolIcon><path d="m12 3 2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4L12 3Z"/></ToolIcon></span>
          <span className="bz11-tools-action-copy"><strong>Create & brainstorm</strong><span>Open Bazaara AI Studio</span></span>
          <span className="bz11-tools-arrow"><ToolIcon><path d="M14 4h6v6m0-6L10 14M8 4H4v16h16v-4"/></ToolIcon></span>
        </a>}
      </div>

      <input ref={input} type="file" hidden aria-label="Choose a text file" accept={ACCEPT} onChange={event => { void read(event.currentTarget.files?.[0]); event.currentTarget.value = ''; }}/>

      {file && <div className="bz11-tools-preview" aria-live="polite">
        <span className="bz11-tools-preview-label">READY TO SEARCH</span>
        <strong className="bz11-tools-filename">{file.name}</strong>
        <p>{file.sample}</p>
        <button className="bz11-tools-insert" type="button" onClick={() => { onInsert(file.sample); onClose(); }}>Use this excerpt {arrow}</button>
        <small>The file stays in your browser. Only this excerpt is sent when you search.</small>
      </div>}
      {error && <p className="bz11-tools-error" role="alert">{error}</p>}
      {!aiStudioHref && <p className="bz11-tools-connection"><ToolIcon><path d="m12 3 2.4 6.6L21 12l-6.6 2.4L12 21l-2.4-6.6L3 12l6.6-2.4L12 3Z"/></ToolIcon>Connect AI Studio to create and brainstorm.</p>}
    </section>
  </div>;
}
