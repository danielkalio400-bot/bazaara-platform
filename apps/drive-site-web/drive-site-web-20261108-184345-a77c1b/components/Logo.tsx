import Link from 'next/link';

export function BrandMark({ inverse = false }: { inverse?: boolean }) {
  return (
    <Link href="/" className={`brand ${inverse ? 'brand-inverse' : ''}`} aria-label="Bazaara Drive home">
      <span className="brand-emblem" aria-hidden="true">
        <svg viewBox="0 0 40 40" fill="none"><path d="M10 8h11.7c8.1 0 12.2 4.2 12.2 11.6 0 7.7-4.6 12.4-12.6 12.4H10V8Z" fill="currentColor" opacity=".16"/><path d="M12 10h8.7c7 0 10.3 3.7 10.3 9.9S27.7 30 20.7 30H12V10Z" stroke="currentColor" strokeWidth="3.3" strokeLinejoin="round"/><path d="M18 15.5h4.2M18 24.5h4.2" stroke="currentColor" strokeWidth="3" strokeLinecap="round"/></svg>
      </span>
      <span className="brand-wordmark"><strong>drive</strong><small>BY BAZAARA</small></span>
    </Link>
  );
}
