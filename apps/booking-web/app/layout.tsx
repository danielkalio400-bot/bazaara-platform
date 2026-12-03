import type {Metadata} from 'next';
import './booking.css';
import './booking-upgrade.css';

export const metadata:Metadata={
  title:'Bazaara Booking',
  description:'Compare supplier offers, manage confirmed reservations and keep your Bazaara travel plans together.',
  robots:{index:false,follow:false},
};
export default function RootLayout({children}:{children:React.ReactNode}) {
  return <html lang="en"><body>{children}</body></html>;
}
