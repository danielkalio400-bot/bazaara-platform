'use client';
import dynamic from 'next/dynamic';
const BookingApp=dynamic(()=>import('./BookingApp'),{
  ssr:false,
  loading:()=> <main className="booking-loading" aria-live="polite"><strong>Bazaara Booking</strong><p>Opening your travel space…</p></main>
});
export default function BookingClient(){return <BookingApp/>;}
