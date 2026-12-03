import type { Product } from './products';
export function ProductGlyph({ product }: { product: Product }) {
  const paths: Record<string, string> = {
    search:'M21 21l-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
    bmap:'M12 22s8-8 8-14a8 8 0 0 0-16 0c0 6 8 14 8 14M12 5v6M9 8h6',
    translate:'M2 5h12M8 2v3M4 5c1 6 5 8 9 10M12 5c-1 5-4 8-10 11M13 22l5-13 5 13M15 18h6',
    news:'M4 3h16v18H4zM7 7h10M7 11h4v4H7zM14 11h3M14 15h3M7 18h10',
    bazlens:'M3 9V5a2 2 0 0 1 2-2h4M15 3h4a2 2 0 0 1 2 2v4M21 15v4a2 2 0 0 1-2 2h-4M9 21H5a2 2 0 0 1-2-2v-4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
    bmail:'M3 5h18v14H3zM3 5l9 8 9-8',
    bazmeet:'M3 6h12v12H3zM15 10l6-4v12l-6-4',
    bchat:'M3 4h18v13H9l-6 5zM7 9h10M7 13h6',
    bazchat:'M3 4h18v13H9l-6 5zM7 9h10M7 13h6',
    bicord:'M8 3L6 21M18 3l-2 18M2 8h20M1 16h20',
    bazcircle:'M8 3L6 21M18 3l-2 18M2 8h20M1 16h20',
    calendar:'M3 5h18v16H3zM7 2v6M17 2v6M3 10h18M7 14h2M13 14h3',
    contacts:'M15 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0M5 21v-3a7 7 0 0 1 14 0v3',
    docs:'M5 3h14v18H5zM8 8h8M8 12h8M8 16h5',
    notes:'M5 3h14v18H5zM8 8h8M8 12h8M8 16h5',
    sheets:'M3 3h18v18H3zM3 9h18M3 15h18M9 3v18M15 3v18',
    slides:'M3 3h18v14H3zM12 17v5M8 22l4-5 4 5M7 7h10M7 11h6',
    forms:'M5 3h14v18H5zM8 8h1M12 8h4M8 12h1M12 12h4M8 16h1M12 16h4',
    'bcloud-drive':'M2 7h8l2 2h10v11H2zM2 7V4h8l2 3',
    bcloud:'M5 18a5 5 0 0 1 0-10 7 7 0 0 1 13-1 5 5 0 0 1 0 11z',
    vault:'M5 10h14v11H5zM8 10V6a4 4 0 0 1 8 0v4M12 14v3',
    photos:'M3 3h18v18H3zM3 17l6-6 5 5 3-3 4 4M16 6h1',
    zimzam:'M5 3h14v18H5zM10 8l5 4-5 4z',
    bazclips:'M5 3h14v18H5zM10 8l5 4-5 4z',
    tasks:'M9 6h11M9 12h11M9 18h11M3 6l1 1 2-3M3 12l1 1 2-3M3 18l1 1 2-3',
  };
  const glyph = paths[product.id];
  return glyph ? <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={glyph}/></svg> : <span className="app-monogram">{product.name.charAt(0)}</span>;
}
