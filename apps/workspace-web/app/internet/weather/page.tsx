import {redirect} from 'next/navigation';
import {weatherURL} from '../../../lib/weather-url.mjs';
export const dynamic='force-dynamic';
export default function Page(){redirect(weatherURL());}
