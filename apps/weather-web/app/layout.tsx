import type {Metadata} from 'next';
import 'maplibre-gl/dist/maplibre-gl.css';
import './weather.css';
import './weather-upgrade.css';
export const metadata:Metadata={title:'Weather · Bazaara',description:'Your local forecast, hourly outlook, saved cities and modeled air quality in Bazaara.',icons:{icon:'/weather-icon.svg'},manifest:'/manifest.webmanifest'};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>}
