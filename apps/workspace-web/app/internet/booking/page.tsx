import {redirect} from 'next/navigation';
import {bookingURL} from '../../../lib/booking-url.mjs';

export const dynamic='force-dynamic';
export default function Page(){redirect(bookingURL());}
