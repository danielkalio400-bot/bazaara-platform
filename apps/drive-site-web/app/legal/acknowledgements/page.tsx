import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { PageHeading } from '../../../components/Shared';

export const metadata: Metadata = { title: 'Acknowledgements' };

export default function Acknowledgements() {
  return <>
    <PageHeading eyebrow="BAZAARA DRIVE" title="Acknowledgements" description="Map data and software used by Drive." />
    <section className="container section compact-section">
      <article className="policy-prose">
        <h2>Maps</h2>
        <p>Map data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>. Drive uses MapLibre GL JS for the interactive map and Leaflet as a fallback.</p>
        <Link href="/legal" className="back-link"><ArrowLeft size={18}/> All legal documents</Link>
      </article>
    </section>
  </>;
}
