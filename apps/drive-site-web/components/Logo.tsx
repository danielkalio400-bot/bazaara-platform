import Link from 'next/link';

/** Account-sourced Bazaara brand asset, not a newly invented Drive symbol. */
export function BrandMark({ inverse = false }: { inverse?: boolean }) {
  return (
    <Link href="/" className={`brand drive-brand ${inverse ? 'brand-inverse' : ''}`} aria-label="Bazaara Drive home">
      <span className="drive-logo-image"><img src="/bazaara-mark.png" alt="" width="44" height="46" /></span>
      <span className="brand-wordmark"><strong>drive<span className="drive-brand-point">.</span></strong><small>BY BAZAARA</small></span>
    </Link>
  );
}
