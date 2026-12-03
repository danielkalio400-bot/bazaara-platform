import WeatherRecords from '../../../../components/WeatherRecords';
import {weatherURL} from '../../../../lib/weather-url.mjs';
export const dynamic='force-dynamic';
export default function Page(){return <WeatherRecords weatherURL={weatherURL()}/>}
