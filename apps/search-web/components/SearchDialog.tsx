'use client';

import { useEffect, useRef, type ReactNode } from 'react';

export default function SearchDialog({ open, title, eyebrow = 'BAZAARA SEARCH', onClose, children }: {
  open: boolean;
  title: string;
  eyebrow?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open || !dialog.current) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const node = dialog.current;
    node.showModal();
    return () => {
      if (node.open) node.close();
      previous?.focus();
    };
  }, [open]);

  if (!open) return null;
  return <dialog ref={dialog} className="bz11-dialog" aria-label={title}
    onCancel={event => { event.preventDefault(); closeRef.current(); }}
    onClick={event => {
      if (event.target !== event.currentTarget) return;
      const rect = event.currentTarget.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) closeRef.current();
    }}>
    <header className="bz11-dialog-header"><div><small>{eyebrow}</small><h2>{title}</h2></div>
      <button type="button" aria-label={`Close ${title}`} onClick={onClose}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
    </header>
    <div className="bz11-dialog-content">{children}</div>
  </dialog>;
}
