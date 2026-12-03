import TravelClient from '../../../../packages/travel-ui/src/TravelClient';
export const metadata={title:'Connected Booking · Bazaara'};
export default function Page(){return <TravelClient mode="booking" apiBase="/api/connected/travel/"/>;}
