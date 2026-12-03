import type { Metadata } from 'next';
import 'maplibre-gl/dist/maplibre-gl.css';
import './auto.css';
export const metadata: Metadata = { title: 'Bazaara Auto 7.0', description: 'Navigation, connected travel and your in-car companion.', icons: { icon: '/auto-icon.svg' }};
export default function RootLayout({children}:{children:React.ReactNode}) { return <html lang="en"><body>{children}</body></html>; }
