import {cookieStreamProxy} from '../../../../../../packages/platform-sync/src/next-gateway';
export const dynamic='force-dynamic';export const runtime='nodejs';
export function GET(req:Request){return cookieStreamProxy(req,process.env.BOOKING_API_ORIGIN||'http://127.0.0.1:4072','x-booking-account');}
