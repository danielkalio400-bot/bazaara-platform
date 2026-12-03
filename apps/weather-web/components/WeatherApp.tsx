'use client';
import { useEffect, useMemo, useState, useRef } from 'react';
import {
  Download,
  Upload,
  ArrowUp,
  ArrowDown,
  ArrowUpRight,
  AirVent,
  ArrowRight,
  BarChart3,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock3,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudRainWind,
  CloudSnow,
  CloudSun,
  Compass,
  Droplets,
  Eye,
  Gauge,
  Globe2,
  Heart,
  Info,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Moon,
  Plus,
  RefreshCcw,
  Search,
  Settings2,
  ShieldCheck,
  Sun,
  Sunrise,
  Sunset,
  Thermometer,
  Trash2,
  Umbrella,
  Wind,
  X,
} from 'lucide-react';
import {parseForecast,parseAir,parsePlace,parsePlaces,numberText,todayIndex,parseExport,exportSettings,type Place,type Forecast as Wx,type Air as AQ,type Settings} from '../lib/model.mjs';
import {readSettings,writeSetting,cachedForecast,storeForecast} from '../lib/storage.mjs';
import WeatherChart from './WeatherChart';
import WeatherHub,{DashboardLayout} from './WeatherHub';
import {readFeatures,writeFeatures,featureState,preferences,unitValue,evaluateRule,quietNow,parseBundle,bundle,FEATURE_KEY} from '../lib/features.mjs';
import WeatherMap from './WeatherMap';
import {appURL} from '../../../packages/internet-ui/src/expanded/core.mjs';
/* BAZAARA_PLATFORM_SYNC_EFFECTS_V1 */
import {useSyncEffect,useSyncGuard} from "../../../packages/platform-sync/src/react";


type Page = 'today' | 'hourly' | 'forecast' | 'map' | 'air' | 'saved';
type Unit = 'c' | 'f';
const port: Place = {
  id: '4.8156:7.0498',
  name: 'Port Harcourt',
  admin: 'Rivers State',
  country: 'Nigeria',
  lat: 4.8156,
  lon: 7.0498,
  timezone: 'Africa/Lagos',
};
const suggestions: Place[] = [
  port,
  {
    id: '6.5244:3.3792',
    name: 'Lagos',
    admin: 'Lagos State',
    country: 'Nigeria',
    lat: 6.5244,
    lon: 3.3792,
    timezone: 'Africa/Lagos',
  },
  {
    id: '9.0765:7.3986',
    name: 'Abuja',
    admin: 'Federal Capital Territory',
    country: 'Nigeria',
    lat: 9.0765,
    lon: 7.3986,
    timezone: 'Africa/Lagos',
  },
];
function fmt(t: number | undefined, unit: Unit) {
  return t == null || !Number.isFinite(t)
    ? '—'
    : Math.round(unit === 'f' ? (t * 9) / 5 + 32 : t) + '°';
}
function windfmt(t: number | undefined, unit: Unit) {
  return t == null || !Number.isFinite(t)
    ? '—'
    : Math.round(unit === 'f' ? t * 0.621371 : t) +
        (unit === 'f' ? ' mph' : ' km/h');
}
function visfmt(t: number | undefined, unit: Unit) {
  return t == null || !Number.isFinite(t)
    ? '—'
    : unit === 'f'
      ? (t / 1609.344).toFixed(1) + ' mi'
      : (t / 1000).toFixed(1) + ' km';
}
function tick(s: string) {
  return s?.split('T')[1]?.slice(0, 5) || '—';
}
function day(s: string, long = false) {
  const d = new Date(
    (s || new Date().toISOString()).slice(0, 10) + 'T12:00:00'
  );
  return d.toLocaleDateString(
    'en-US',
    long
      ? { weekday: 'long', month: 'long', day: 'numeric' }
      : { weekday: 'short', month: 'short', day: 'numeric' }
  );
}
function weatherName(code: number) {
  if(!Number.isFinite(code))return 'Conditions unavailable';
  if (code === 0) return 'Clear skies';
  if (code <= 2) return 'Partly cloudy';
  if (code === 3) return 'Overcast';
  if (code <= 48) return 'Foggy';
  if (code <= 57) return 'Light drizzle';
  if (code <= 67) return 'Rain';
  if (code <= 77) return 'Snow';
  if (code <= 82) return 'Rain showers';
  if (code <= 86) return 'Snow showers';
  if (code >= 95) return 'Thunderstorms';
  return 'Variable weather';
}
function Icon({
  code = 1,
  daytime = true,
  size = 28,
}: {
  code?: number;
  daytime?: boolean;
  size?: number;
}) {
  if(!Number.isFinite(code))return <Cloud size={size}/>;
  if (code === 0) return daytime ? <Sun size={size} /> : <Moon size={size} />;
  if (code <= 2)
    return daytime ? <CloudSun size={size} /> : <CloudMoon size={size} />;
  if (code === 3) return <Cloud size={size} />;
  if (code <= 48) return <CloudFog size={size} />;
  if (code <= 57) return <CloudDrizzle size={size} />;
  if (code <= 67) return <CloudRain size={size} />;
  if (code <= 77) return <CloudSnow size={size} />;
  if (code <= 82) return <CloudRainWind size={size} />;
  if (code <= 86) return <CloudSnow size={size} />;
  return <CloudLightning size={size} />;
}
function airLabel(n: number | undefined) {
  if (n == null)
    return {
      text: 'Unavailable',
      color: '#7d8eab',
      note: 'Live air-quality estimates are unavailable.',
    };
  if (n <= 50)
    return {
      text: 'Good',
      color: '#35ad86',
      note: 'Air quality is generally satisfactory.',
    };
  if (n <= 100)
    return {
      text: 'Moderate',
      color: '#e2b453',
      note: 'Sensitive people may notice air pollution.',
    };
  if (n <= 150)
    return {
      text: 'Unhealthy for sensitive groups',
      color: '#df9851',
      note: 'Sensitive people may limit prolonged outdoor exertion.',
    };
  if (n <= 200)
    return {
      text: 'Unhealthy',
      color: '#eb6f72',
      note: 'Consider reducing prolonged outdoor exertion.',
    };
  if (n <= 300)
    return {
      text: 'Very unhealthy',
      color: '#bb6da2',
      note: 'Follow local health guidance.',
    };
  return {
    text: 'Hazardous',
    color: '#ad5a6a',
    note: 'Follow official local health alerts.',
  };
}
const endpoint=(operation:string,p:Place)=>'/api/weather/'+operation+'?'+new URLSearchParams({lat:String(p.lat),lon:String(p.lon)});
async function request(url:string,signal:AbortSignal){const response=await fetch(url,{signal});const json=await response.json();if(!response.ok)throw Error(json.error||'The weather service is unavailable.');return json;}
const browserStorage={getItem:(key:string)=>window.localStorage.getItem(key),setItem:(key:string,value:string)=>window.localStorage.setItem(key,value)};
function initialSettings(){const initial=readSettings(browserStorage,{place:port,cities:[port,suggestions[1]],unit:'c',theme:'light'});try{const u=new URL(window.location.href);if(u.searchParams.has('lat')&&u.searchParams.has('lon')){const lat=u.searchParams.get('lat')!,lon=u.searchParams.get('lon')!;if(!lat.trim()||!lon.trim())throw Error();initial.data.place=parsePlace({name:u.searchParams.get('name')||'Selected location',lat:Number(lat),lon:Number(lon),admin:'',country:''});}}catch{initial.error='The location link could not be read. Your saved location was kept.';}return initial;}
function downloadSettings(value:Settings,features?:ReturnType<typeof featureState>){let raw:unknown;try{const text=localStorage.getItem(FEATURE_KEY);if(text){try{featureState(JSON.parse(text));}catch{raw=text;}}}catch{}const blob=new Blob([JSON.stringify({...bundle(value,features||featureState()),...(raw?{unreadableAdvancedRecords:raw}:{})},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='bazaara-weather-settings.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
const tabs: [Page, string, typeof Sun][] = [
  ['today', 'Overview', Sun],
  ['hourly', 'Hourly forecast', Clock3],
  ['forecast', '14-day forecast', CalendarDays],
  ['map', 'Location map', MapIcon],
  ['air', 'Air quality', AirVent],
  ['saved', 'Saved cities', Heart],
];
export default function WeatherApp() {
const __bzEffectGuard3=useSyncGuard();

const __bzEffectGuard2=useSyncGuard();

const __bzEffectGuard1=useSyncGuard();

const __bzEffectGuard0=useSyncGuard();

  const [initial]=useState(initialSettings);
  const [place,setPlaceState]=useState<Place>(initial.data.place);
  const [cities,setCitiesState]=useState<Place[]>(initial.data.cities);
  const cityRef=useRef(cities);
  const [unit,setUnitState]=useState<Unit>(initial.data.unit);
  const [theme,setThemeState]=useState<'dark'|'light'>(initial.data.theme);
  const [advancedInitial]=useState(()=>readFeatures(browserStorage));
  const [features,setFeaturesState]=useState<ReturnType<typeof featureState>>(advancedInitial.data);
  const featureRef=useRef(features),advancedBroken=useRef(!!advancedInitial.error),freshAt=useRef(0);
  const prefs=features.prefs;
  const [systemDark,setSystemDark]=useState(false),[forecastSource,setForecastSource]=useState('Open-Meteo');
  const resolvedTheme=prefs.systemTheme?(systemDark?'dark':'light'):theme;
  const [storageError,setStorageError]=useState(initial.error||advancedInitial.error);
  function setFeatures(value:ReturnType<typeof featureState>){const valid=featureState(value);featureRef.current=valid;setFeaturesState(valid);if(!advancedBroken.current){const issue=writeFeatures(browserStorage,valid);if(issue)setStorageError(issue);}else setStorageError('The unreadable advanced record is preserved. Changes remain in this session; export settings before closing or review a valid import.');}
  function windfmt(value:number|undefined,_unit:Unit){return unitValue(value,'wind',prefs,unit).text;}
  function visfmt(value:number|undefined,_unit:Unit){return unitValue(value,'visibility',prefs,unit).text;}
  function day(value:string,long=false){return new Date((value||new Date().toISOString()).slice(0,10)+'T12:00:00').toLocaleDateString(prefs.locale,long?{weekday:'long',month:'long',day:'numeric'}:{weekday:'short',month:'short',day:'numeric'});}

  const [stale,setStale]=useState(false),[airUpdated,setAirUpdated]=useState('');
  const [importPreview,setImportPreview]=useState<(Settings&{features?:ReturnType<typeof featureState>})|null>(null),[importError,setImportError]=useState('');
  const searchDialog=useRef<HTMLDialogElement>(null),settingsDialog=useRef<HTMLDialogElement>(null);
  const [links,setLinks]=useState<Record<string,string>>({});
  const readPage=()=>{const page=window.location.hash.slice(1);return ['today','hourly','forecast','map','air','saved'].includes(page)?page as Page:'today';};
  const [page,setPageState]=useState<Page>(readPage);
  function setPage(p:Page){setPageState(p);if(window.location.hash!=='#'+p)window.history.pushState({},'',window.location.pathname+window.location.search+'#'+p);window.scrollTo({top:0,behavior:'instant'});}
  function persist(key:keyof Settings,value:unknown){const error=writeSetting(browserStorage,key,value);if(error)setStorageError(error);}
  function setPlace(p:Place){const valid=parsePlace(p);setPlaceState(valid);persist('place',valid);}
  function setCities(action:Place[]|((old:Place[])=>Place[])){const next=parsePlaces(typeof action==='function'?action(cityRef.current):action);cityRef.current=next;setCitiesState(next);persist('cities',next);}
  function setUnit(value:Unit){setUnitState(value);persist('unit',value);}
  function setTheme(value:'light'|'dark'){setThemeState(value);persist('theme',value);if(featureRef.current.prefs.systemTheme)setFeatures({...featureRef.current,prefs:{...featureRef.current.prefs,systemTheme:false}});}
  const [wx, setWx] = useState<Wx | null>(null);
  const [aq, setAq] = useState<AQ | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [airError, setAirError] = useState('');
  const [updated, setUpdated] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [searchMode,setSearchMode]=useState('city');
  const [results, setResults] = useState<Place[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [settings, setSettings] = useState(false);
  const [selDay, setSelDay] = useState(1);
  const [hoursCount, setHoursCount] = useState(24);
  const [chart, setChart] = useState<
    'Temperature' | 'Rain chance' | 'Wind speed' | 'Humidity'
  >('Temperature');
  const [now, setNow] = useState(new Date());
  const [message, setMessage] = useState('');
  const [cityTemps, setCityTemps] = useState<Record<string, number>>({});
  useEffect(()=>{let config={};try{config=JSON.parse(process.env.NEXT_PUBLIC_BAZAARA_APP_URLS||'{}');}catch{}const next:Record<string,string>={};for(const name of ['workspace','maps','travel','auto','booking']){const url=appURL(name,window.location,config);if(url)next[name]=url;}setLinks(next);const pop=()=>setPageState(readPage());window.addEventListener('popstate',pop);window.addEventListener('hashchange',pop);return()=>{window.removeEventListener('popstate',pop);window.removeEventListener('hashchange',pop);};},[]);
  useEffect(()=>{const media=window.matchMedia('(prefers-color-scheme: dark)'),change=()=>setSystemDark(media.matches);change();media.addEventListener('change',change);return()=>media.removeEventListener('change',change);},[]);
  useSyncEffect(()=>{
const __bzEffectCurrent0=__bzEffectGuard0();
const q=new URL(window.location.href).searchParams.get('q');if(q&&!new URL(window.location.href).searchParams.has('lat')){((value:Parameters<typeof setSearchText>[0])=>__bzEffectCurrent0(true)?setSearchText(value):undefined)(q.slice(0,100));((value:Parameters<typeof setSearchOpen>[0])=>__bzEffectCurrent0()?setSearchOpen(value):undefined)(true);}},[],["account","platform"],{...({}),onAccessLost:()=>{__bzEffectGuard3();__bzEffectGuard2();__bzEffectGuard1();__bzEffectGuard0();setSystemDark(false);setStale(false);setAirUpdated('');setImportPreview(null);setImportError('Your access changed. Sign in again or contact an authorized administrator.');setLinks({});setWx(null);setAq(null);setLoading(true);setError('Your access changed. Sign in again or contact an authorized administrator.');setAirError('Your access changed. Sign in again or contact an authorized administrator.');setUpdated('');setSearchOpen(false);setSearching(false);setSearchError('Your access changed. Sign in again or contact an authorized administrator.');setSettings(false);setMessage('');setCityTemps({});}});
  useEffect(()=>{if(!prefs.refresh)return;const tick=()=>{if(document.visibilityState==='visible'&&navigator.onLine)setPlaceState(p=>({...p}));};const timer=setInterval(tick,prefs.refresh*60000);window.addEventListener('online',tick);document.addEventListener('visibilitychange',tick);return()=>{clearInterval(timer);window.removeEventListener('online',tick);document.removeEventListener('visibilitychange',tick);};},[prefs.refresh]);
  useEffect(()=>{const dialog=searchOpen?searchDialog.current:settings?settingsDialog.current:null;if(!dialog)return;const previous=document.body.style.overflow;document.body.style.overflow='hidden';dialog.showModal();return()=>{dialog.close();document.body.style.overflow=previous;};},[searchOpen,settings]);
  useEffect(()=>{if(!settings){setImportPreview(null);setImportError('');}},[settings]);
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(''), 3800);
    return () => clearTimeout(t);
  }, [message]);
  useSyncEffect(()=>{
const __bzEffectCurrent1=__bzEffectGuard1();

    const c=new AbortController();((value:Parameters<typeof setLoading>[0])=>__bzEffectCurrent1()?setLoading(value):undefined)(true);((value:Parameters<typeof setError>[0])=>__bzEffectCurrent1()?setError(value):undefined)('');((value:Parameters<typeof setAirError>[0])=>__bzEffectCurrent1()?setAirError(value):undefined)('');((value:Parameters<typeof setAq>[0])=>__bzEffectCurrent1()?setAq(value):undefined)(null);((value:Parameters<typeof setAirUpdated>[0])=>__bzEffectCurrent1()?setAirUpdated(value):undefined)('');
    const cached=cachedForecast(browserStorage,place,Date.now(),prefs.model);((value:Parameters<typeof setWx>[0])=>__bzEffectCurrent1()?setWx(value):undefined)(cached?.forecast||null);((value:Parameters<typeof setStale>[0])=>__bzEffectCurrent1()?setStale(value):undefined)(!!cached);
    const stamp=(at:number,zone:string)=>new Date(at).toLocaleString('en',{timeZone:zone,month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
    freshAt.current=0;if(cached){((value:Parameters<typeof setUpdated>[0])=>__bzEffectCurrent1()?setUpdated(value):undefined)(stamp(cached.at,cached.forecast.timezone));((value:Parameters<typeof setForecastSource>[0])=>__bzEffectCurrent1()?setForecastSource(value):undefined)(cached.source||'Saved model forecast');}else ((value:Parameters<typeof setUpdated>[0])=>__bzEffectCurrent1()?setUpdated(value):undefined)('');
    void request(endpoint('forecast',place)+'&model='+encodeURIComponent(prefs.model),c.signal).then(result=>{if(c.signal.aborted)return;const forecast=parseForecast(result.data);const retrieved=Date.parse(result.retrievedAt);const at=Number.isFinite(retrieved)?retrieved:Date.now();((value:Parameters<typeof setWx>[0])=>__bzEffectCurrent1()?setWx(value):undefined)(forecast);const tripDate=new URL(window.location.href).searchParams.get('date');((value:Parameters<typeof setSelDay>[0])=>__bzEffectCurrent1()?setSelDay(value):undefined)(tripDate&&forecast.daily.time.includes(tripDate)?forecast.daily.time.indexOf(tripDate):todayIndex(forecast));((value:Parameters<typeof setUpdated>[0])=>__bzEffectCurrent1()?setUpdated(value):undefined)(stamp(at,forecast.timezone));((value:Parameters<typeof setStale>[0])=>__bzEffectCurrent1()?setStale(value):undefined)(Boolean(result.offline));freshAt.current=result.offline?0:at;((value:Parameters<typeof setForecastSource>[0])=>__bzEffectCurrent1()?setForecastSource(value):undefined)(result.source||'Forecast provider');const error=storeForecast(browserStorage,place,forecast,at,{model:prefs.model,source:result.source||'Open-Meteo'});if(error)((value:Parameters<typeof setStorageError>[0])=>__bzEffectCurrent1()?setStorageError(value):undefined)(error);}).catch(error=>{if(!c.signal.aborted)((value:Parameters<typeof setError>[0])=>__bzEffectCurrent1()?setError(value):undefined)(error instanceof Error?error.message:'Unable to load forecast.');}).finally(()=>{if(!c.signal.aborted)((value:Parameters<typeof setLoading>[0])=>__bzEffectCurrent1()?setLoading(value):undefined)(false);});
    void request(endpoint('air',place),c.signal).then(result=>{if(c.signal.aborted)return;((value:Parameters<typeof setAq>[0])=>__bzEffectCurrent1()?setAq(value):undefined)(parseAir(result.data));((value:Parameters<typeof setAirUpdated>[0])=>__bzEffectCurrent1()?setAirUpdated(value):undefined)(new Date(result.retrievedAt).toLocaleString());}).catch(error=>{if(!c.signal.aborted)((value:Parameters<typeof setAirError>[0])=>__bzEffectCurrent1()?setAirError(value):undefined)(error instanceof Error?error.message:'Air data unavailable.');});
    return()=>c.abort();
  },[place,prefs.model],["account","platform"],{...({}),onAccessLost:()=>{__bzEffectGuard3();__bzEffectGuard2();__bzEffectGuard1();__bzEffectGuard0();setSystemDark(false);setStale(false);setAirUpdated('');setImportPreview(null);setImportError('Your access changed. Sign in again or contact an authorized administrator.');setLinks({});setWx(null);setAq(null);setLoading(true);setError('Your access changed. Sign in again or contact an authorized administrator.');setAirError('Your access changed. Sign in again or contact an authorized administrator.');setUpdated('');setSearchOpen(false);setSearching(false);setSearchError('Your access changed. Sign in again or contact an authorized administrator.');setSettings(false);setMessage('');setCityTemps({});}});
  useSyncEffect(()=>{
const __bzEffectCurrent2=__bzEffectGuard2();
const c=new AbortController();((value:Parameters<typeof setCityTemps>[0])=>__bzEffectCurrent2()?setCityTemps(value):undefined)({});if(!cities.length)return;void request('/api/weather/cities?'+new URLSearchParams({latitudes:cities.map(p=>p.lat).join(','),longitudes:cities.map(p=>p.lon).join(',')}),c.signal).then(result=>{if(c.signal.aborted||!Array.isArray(result.data))return;const rows=cities.flatMap((p,i)=>Number.isFinite(result.data[i])?[[p.id,result.data[i]]]:[]);((value:Parameters<typeof setCityTemps>[0])=>__bzEffectCurrent2()?setCityTemps(value):undefined)(Object.fromEntries(rows));}).catch(()=>{});return()=>c.abort();},[cities],["account","platform"],{...({}),onAccessLost:()=>{__bzEffectGuard3();__bzEffectGuard2();__bzEffectGuard1();__bzEffectGuard0();setSystemDark(false);setStale(false);setAirUpdated('');setImportPreview(null);setImportError('Your access changed. Sign in again or contact an authorized administrator.');setLinks({});setWx(null);setAq(null);setLoading(true);setError('Your access changed. Sign in again or contact an authorized administrator.');setAirError('Your access changed. Sign in again or contact an authorized administrator.');setUpdated('');setSearchOpen(false);setSearching(false);setSearchError('Your access changed. Sign in again or contact an authorized administrator.');setSettings(false);setMessage('');setCityTemps({});}});
  useSyncEffect(() => {
const __bzEffectCurrent3=__bzEffectGuard3();

    const q = searchText.trim();
    if (q.length < (searchMode==='address'?3:2)) {
      ((value:Parameters<typeof setResults>[0])=>__bzEffectCurrent3(true)?setResults(value):undefined)([]);
      ((value:Parameters<typeof setSearching>[0])=>__bzEffectCurrent3()?setSearching(value):undefined)(false);
      ((value:Parameters<typeof setSearchError>[0])=>__bzEffectCurrent3()?setSearchError(value):undefined)('');
      return;
    }
    const c = new AbortController();
    ((value:Parameters<typeof setSearching>[0])=>__bzEffectCurrent3()?setSearching(value):undefined)(true);
    ((value:Parameters<typeof setSearchError>[0])=>__bzEffectCurrent3()?setSearchError(value):undefined)('');
    const t = setTimeout(async () => {
      try {
        const json=await request('/api/weather/'+(searchMode==='address'?'address':'search')+'?'+new URLSearchParams({q}),c.signal);
        if(!c.signal.aborted)((value:Parameters<typeof setResults>[0])=>__bzEffectCurrent3(true)?setResults(value):undefined)(parsePlaces(json.data));
      } catch (e) {
        if (!c.signal.aborted)
          ((value:Parameters<typeof setSearchError>[0])=>__bzEffectCurrent3()?setSearchError(value):undefined)(e instanceof Error ? e.message : 'Location search failed.');
      } finally {
        if (!c.signal.aborted) ((value:Parameters<typeof setSearching>[0])=>__bzEffectCurrent3()?setSearching(value):undefined)(false);
      }
    }, 350);
    return () => {
      clearTimeout(t);
      c.abort();
    };
  }, [searchText,searchMode],["account","platform"],{...({}),onAccessLost:()=>{__bzEffectGuard3();__bzEffectGuard2();__bzEffectGuard1();__bzEffectGuard0();setSystemDark(false);setStale(false);setAirUpdated('');setImportPreview(null);setImportError('Your access changed. Sign in again or contact an authorized administrator.');setLinks({});setWx(null);setAq(null);setLoading(true);setError('Your access changed. Sign in again or contact an authorized administrator.');setAirError('Your access changed. Sign in again or contact an authorized administrator.');setUpdated('');setSearchOpen(false);setSearching(false);setSearchError('Your access changed. Sign in again or contact an authorized administrator.');setSettings(false);setMessage('');setCityTemps({});}});
  useEffect(()=>{if(!wx||stale||!prefs.notifications||quietNow(prefs)||Date.now()-freshAt.current>600000)return;const next=featureRef.current,found=next.rules.filter(r=>r.place.id===place.id).map(r=>evaluateRule(r,wx,aq)).filter((n):n is NonNullable<typeof n>=>n!==null).filter(n=>!next.inbox.some(old=>old.id===n!.id));if(!found.length)return;setFeatures({...next,inbox:[...next.inbox,...found].slice(-100)});if('Notification'in window&&Notification.permission==='granted'&&'serviceWorker'in navigator)void navigator.serviceWorker.ready.then(async registration=>{for(const event of found)await registration.showNotification(event!.title,{body:event!.body,tag:event!.id,icon:'/weather-icon.svg'});}).catch(()=>{});},[wx,aq,stale,place.id,features.rules,prefs.notifications,prefs.quietStart,prefs.quietEnd,prefs.quietZone,now]);
  function choose(p: Place) {
    setPlace(p);
    setPage('today');
    setSelDay(0);
    setSearchOpen(false);
    setSearchText('');
  }
  function saved(p: Place) {
    return cities.some(x => x.id === p.id);
  }
  function toggleCity(p:Place){const exists=saved(p);if(!exists&&cities.length>=12){setMessage('You can save up to 12 cities. Remove one before adding another.');return;}setCities(old=>exists?old.filter(x=>x.id!==p.id):[...old,p]);setMessage(exists?'Removed '+p.name+' from saved cities':'Saved '+p.name);}
  function moveCity(index:number,delta:number){setCities(old=>{const next=[...old],target=index+delta;if(target<0||target>=next.length)return next;[next[index],next[target]]=[next[target],next[index]];return next;});}
  async function importSettings(file?:File){if(!file)return;try{if(file.size>900000)throw Error('The settings file exceeds 900 KB.');setImportPreview(parseBundle(JSON.parse(await file.text())));setImportError('');}catch(e){setImportPreview(null);setImportError(e instanceof Error?e.message:'Choose a valid Weather settings export.');}}
  function locate() {
    if (!navigator.geolocation) {
      setMessage('Geolocation is unsupported; please search by city.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      p => {
        const lat = p.coords.latitude,
          lon = p.coords.longitude;
        choose({
          id: lat.toFixed(4) + ':' + lon.toFixed(4),
          name: 'Current location',
          admin: 'Coordinates',
          country: lat.toFixed(2) + '°, ' + lon.toFixed(2) + '°',
          lat,
          lon,
        });
        setMessage('Location shared for this forecast');
      },
      e =>
        setMessage(
          e.code === 1
            ? 'Location permission denied. Search by city instead.'
            : 'Location unavailable. Search by city instead.'
        ),
      { timeout: 11000, enableHighAccuracy: false, maximumAge: 300000 }
    );
  }
  function localTime() {
    try {
      return new Intl.DateTimeFormat(prefs.locale, {
        timeZone: wx?.timezone || place.timezone || 'Africa/Lagos',
        hour: 'numeric',
        minute: '2-digit',
      }).format(now);
    } catch {
      return now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
  }
  const curr = wx?.current,
    daily = wx?.daily,
    hourly = wx?.hourly;
  const hourStart = hourly
    ? (()=>{const i=hourly.time.findIndex(s=>s>=(curr?.time||'').slice(0,13)+':00');return i<0?hourly.time.length:i;})()
    : 0;
  const hours = hourly
    ? hourly.time.slice(hourStart, hourStart + hoursCount).map((time, i) => {
        const k = i + hourStart;
        return {
          time,
          temperature: hourly.temperature_2m[k],
          rain: hourly.precipitation_probability[k],
          wind: hourly.wind_speed_10m[k],
          humidity: hourly.relative_humidity_2m[k],
          code: hourly.weather_code[k],
          uv: hourly.uv_index[k],
          visibility: hourly.visibility[k],
          dew: hourly.dew_point_2m[k],
        };
      })
    : [];
  const aqIndex = aq?.current?.us_aqi,
    quality = airLabel(aqIndex);
  const pageTitle = Object.fromEntries([
    ['today', 'Today’s overview'],
    ['hourly', 'Hourly forecast'],
    ['forecast', '14-day forecast'],
    ['map', 'Location map'],
    ['air', 'Air quality'],
    ['saved', 'Your saved cities'],
  ])[page];
  const currentDay = wx?todayIndex(wx):0;
  const selectedDateIndex=Math.max(currentDay,Math.min(selDay,Math.max(0,(daily?.time.length||1)-1)));
  const windDirection = (n: number) =>
    Number.isFinite(n)?['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(n / 45) % 8]:'—';
  function metric(
    label: string,
    value: string,
    icon: React.ReactNode,
    subtitle: string
  ) {
    return (
      <div className="metric">
        <div className="metric-label">
          <span>{icon}</span>
          <small>{label}</small>
        </div>
        <strong>{value}</strong>
        <p>{subtitle}</p>
      </div>
    );
  }
  function dayRow(i: number) {
    if (!daily) return null;
    return (
      <button
        key={daily.time[i]}
        className={'day-row' + (selDay === i ? ' chosen' : '')}
        onClick={() => {
          setSelDay(i);
          setPage('forecast');
        }}
      >
        <b>{i === currentDay ? 'Today' : i === currentDay+1 ? 'Tomorrow' : day(daily.time[i])}</b>
        <span className="day-code">
          <Icon code={daily.weather_code[i]} size={24} />
          <small>{weatherName(daily.weather_code[i])}</small>
        </span>
        <span className="blue">
          <Droplets size={13} />
          {numberText(daily.precipitation_probability_max[i],'%')}
        </span>
        <span className="temps">
          <small>{fmt(daily.temperature_2m_min[i], unit)}</small>
          <i />
          <b>{fmt(daily.temperature_2m_max[i], unit)}</b>
        </span>
        <ChevronRight size={16} className="row-arrow" />
      </button>
    );
  }
  function chartView(){return <WeatherChart hours={hours} unit={unit} metric={chart} prefs={prefs}/>;}
  const scene = !curr||!Number.isFinite(curr.weather_code)
    ? 'clouds'
    : curr.is_day===0
      ? 'night'
      : [51, 53, 55, 61, 63, 65, 80, 81, 82, 95, 96, 99].includes(
            curr.weather_code
          )
        ? 'rain'
        : curr.weather_code >= 2
          ? 'clouds'
          : 'sun';
  return (
    <div className={'weather' + (resolvedTheme === 'dark' ? ' dark' : '')}><a className="weather-skip" href="#weather-content">Skip to weather</a>
      <div className="weather-layout">
        <aside className="sidebar">
          <button className="brand" onClick={() => setPage('today')}>
            <span className="brand-mark">
              <CloudSun size={25} />
            </span>
            <span>
              Bazaara<span className="brand-dot">.</span>
              <small>WEATHER</small>
            </span>
          </button>
          <div className="side-label">EXPLORE</div>
          <nav className="side-nav" aria-label="Weather navigation">
            {tabs.map(([id, name, Component]) => (
              <button
                className={page === id ? 'active' : ''}
                aria-current={page===id?'page':undefined}
                key={id}
                onClick={() => setPage(id)}
              >
                <Component size={19} />
                {name}
                {page === id && <span className="on-indicator" />}
              </button>
            ))}
          </nav>
          <div className="line" />
          <div className="side-heading">
            MY LOCATIONS
            <button title="Find a city" onClick={() => setSearchOpen(true)}>
              <Plus size={18} />
            </button>
          </div>
          <div className="places-list">
            {cities.map(p => (
              <button
                className={place.id === p.id ? 'selected' : ''}
                key={p.id}
                onClick={() => choose(p)}
              >
                <MapPin size={17} />
                <span>
                  {p.name}
                  <small>{p.country}</small>
                </span>
                {cityTemps[p.id] !== undefined && (
                  <b>{fmt(cityTemps[p.id], unit)}</b>
                )}
              </button>
            ))}
          </div>
          <div className="side-bottom">
            <div className="service-box">
              <Globe2 size={24} />
              <b>Forecast models</b>
              <p>
                Weather and air data supplied by Open-Meteo. No account
                required.
              </p>
            </div>
            <button onClick={() => setSettings(true)}>
              <Settings2 size={18} /> Preferences
            </button>
          </div>
        </aside>
        <div className="right-pane">
          <header className="topbar">
            <div className="mobile-brand">
              <CloudSun size={24} />
              <b>
                Bazaara<span>.</span> Weather
              </b>
            </div>
            <div className="breadcrumb">
              WEATHER <span>/ {pageTitle}</span>
            </div>
            <div className="top-actions">
              {links.workspace&&<a className="workspace-link" href={links.workspace}>All apps <ArrowUpRight size={14}/></a>}
              <button
                className="city-control"
                onClick={() => setSearchOpen(true)}
              >
                <MapPin size={17} />
                <span>{place.name}</span>
                <ChevronDown size={15} />
              </button>
              <button
                title="Use my location"
                aria-label="Use my location"
                onClick={locate}
              >
                <LocateFixed size={19} />
              </button>
              <button
                title="Refresh live forecast"
                aria-label="Refresh"
                onClick={() => {
                  setPlace({ ...place });
                }}
              >
                <RefreshCcw size={18} />
              </button>
              <button
                className="unit-button"
                aria-label="Switch temperature units"
                onClick={() => setUnit(unit === 'c' ? 'f' : 'c')}
              >
                {unit === 'c' ? '°C' : '°F'}
              </button>
              <button
                title="Preferences"
                aria-label="Preferences"
                onClick={() => setSettings(true)}
              >
                <Settings2 size={20} />
              </button>
            </div>
          </header>
          <main className="content" id="weather-content" tabIndex={-1}>
            <div className="intro">
              <div>
                <span className="kicker">
                  <i className="live-dot" />{' '}
                  {wx ? stale?'SAVED FORECAST':'FORECAST DATA' : 'WEATHER DASHBOARD'} /{' '}
                  {day(curr?.time || new Date().toISOString(), true)}
                </span>
                <h1>
                  {pageTitle}
                  <span>.</span>
                </h1>
                <p>
                  {place.name}
                  {place.admin ? ', ' + place.admin : ''}
                  {place.country ? ', ' + place.country : ''} <i>·</i>{' '}
                  {wx ? 'Local time ' + localTime() : 'Live data requested'}
                </p>
              </div>
              <button
                className={'save-action' + (saved(place) ? ' is-saved' : '')}
                onClick={() => toggleCity(place)}
              >
                <Heart
                  size={17}
                  fill={saved(place) ? 'currentColor' : 'none'}
                />
                {saved(place) ? 'Saved' : 'Save city'}
              </button>
            </div>
            <WeatherHub place={place} cities={cities} wx={wx} air={aq} unit={unit} theme={theme} features={features} setFeatures={setFeatures} choose={choose} saveCity={p=>{if(!saved(p))toggleCity(p);else setMessage(p.name+' is already saved.');}} setUnit={setUnit} setPage={p=>setPage(p as Page)} updated={updated} stale={stale} links={links} page={page} applySettings={value=>{setPlace(value.place);setCities(value.cities);setUnit(value.unit);setTheme(value.theme);if('features'in value){advancedBroken.current=false;setFeatures((value as Settings&{features:ReturnType<typeof featureState>}).features);}}}/>
            {new URL(window.location.href).searchParams.get('date')&&wx&&!daily?.time.includes(new URL(window.location.href).searchParams.get('date')!)&&<p className="feature-note">The linked trip date is outside the available forecast period. Current dates are shown; a long-range forecast has not been invented.</p>}
            {loading&&!wx && (
              <div className="loading">
                <CloudSun size={51} />
                <h2>Checking the sky over {place.name}</h2>
                <p>Retrieving the current live forecast…</p>
                <span />
              </div>
            )}
            {storageError&&<div className="storage-warning" role="status">{storageError}<button onClick={()=>downloadSettings({place,cities,unit,theme},features)}>Export settings</button></div>}
            {stale&&wx&&<p className="cached-notice" role="status">Showing a saved forecast from {updated}. {loading?'Checking for an update…':'Conditions may have changed.'}</p>}
            {error && (
              <div className="error" role="alert">
                <CloudRain size={26} />
                <span>
                  <b>Weather service unavailable</b>
                  <small>
                    {error} {stale?'The saved forecast is labeled above.':'No sample temperatures are shown as live readings.'}
                  </small>
                </span>
                <button onClick={() => setPlace({ ...place })}>Retry</button>
              </div>
            )}
            {wx && curr && daily && hourly && page === 'today' && (
              <>
                <div className={'hero ' + scene}>
                  <div className="hero-copy">
                    <span className="hero-tag">{stale?'SAVED FORECAST':'CURRENT FORECAST'}</span>
                    <div className="hero-temp">
                      <Icon
                        code={curr.weather_code}
                        daytime={Boolean(curr.is_day)}
                        size={69}
                      />
                      <strong>{fmt(curr.temperature_2m, unit)}</strong>
                    </div>
                    <h2>{weatherName(curr.weather_code)}</h2>
                    <p>
                      Feels like {fmt(curr.apparent_temperature, unit)}{' '}
                      <span>·</span> H:{' '}
                      {fmt(daily.temperature_2m_max[currentDay], unit)} L:{' '}
                      {fmt(daily.temperature_2m_min[currentDay], unit)}
                    </p>
                    <div className="hero-stats">
                      <span>
                        <Droplets size={16} />
                        {numberText(curr.relative_humidity_2m,'%')} humidity
                      </span>
                      <span>
                        <Wind size={16} />
                        {windfmt(curr.wind_speed_10m, unit)}
                      </span>
                      <span>
                        <Umbrella size={16} />
                        {unitValue(curr.precipitation,'rain',prefs,unit).text}
                      </span>
                    </div>
                  </div>
                  <div className="hero-art">
                    <span className="sky-sun" />
                    <span className="sky-cloud sky-1" />
                    <span className="sky-cloud sky-2" />
                  </div>
                  <div className="hero-side">
                    <small>YOUR LOCAL FORECAST</small>
                    <strong>{tick(curr.time)}</strong>
                    <span>{wx.timezone}</span>
                    <hr />
                    <p>
                      {daily.precipitation_probability_max[currentDay] >= 50
                        ? 'Rain is possible today. Plan ahead.'
                        : 'Explore the outlook before heading out.'}
                    </p>
                    <button onClick={() => setPage('hourly')}>
                      View hourly <ArrowRight size={16} />
                    </button>
                  </div>
                </div>
                <DashboardLayout order={prefs.blocks}><div className="top-grid">
                  <section className="card hourly-card">
                    <div className="card-title">
                      <div>
                        <span className="kicker">TODAY</span>
                        <h2>Hourly forecast</h2>
                      </div>
                      <button onClick={() => setPage('hourly')}>
                        See all <ArrowRight size={16} />
                      </button>
                    </div>
                    <div className="hourly-strip">
                      {hours.slice(0, 10).map((h, i) => (
                        <div key={h.time}>
                          <span>{i === 0 ? 'Now' : tick(h.time)}</span>
                          <Icon code={h.code} size={25} />
                          <b>{fmt(h.temperature, unit)}</b>
                          <small>
                            <Droplets size={12} />
                            {numberText(h.rain,'%')}
                          </small>
                        </div>
                      ))}
                    </div>
                  </section>
                  <section className="card today-card">
                    <div className="card-title">
                      <div>
                        <span className="kicker">QUICK READ</span>
                        <h2>Today at a glance</h2>
                      </div>
                      <Sun size={19} />
                    </div>
                    <p>
                      <b>{weatherName(curr.weather_code)}.</b> Highs around{' '}
                      {fmt(daily.temperature_2m_max[currentDay], unit)}, with a{' '}
                      {numberText(daily.precipitation_probability_max[currentDay],'%')}
                      peak chance of precipitation.
                    </p>
                    <div>
                      <span>
                        <Umbrella size={17} /> Rain chance
                      </span>
                      <b>{numberText(daily.precipitation_probability_max[currentDay],'%')}</b>
                    </div>
                    <div>
                      <span>
                        <Sun size={17} /> Max UV index
                      </span>
                      <b>{numberText(daily.uv_index_max[currentDay])}</b>
                    </div>
                    <div>
                      <span>
                        <Wind size={17} /> Peak wind
                      </span>
                      <b>
                        {windfmt(daily.wind_speed_10m_max[currentDay], unit)}
                      </b>
                    </div>
                  </section>
                </div>
                <div className="middle-grid">
                  <section className="card week">
                    <div className="card-title">
                      <div>
                        <span className="kicker">LOOKING AHEAD</span>
                        <h2>Next 7 days</h2>
                      </div>
                      <button onClick={() => setPage('forecast')}>
                        14 days <ArrowRight size={16} />
                      </button>
                    </div>
                    {daily.time.slice(currentDay, currentDay+7).map((_, j) => dayRow(j + currentDay))}
                  </section>
                  <div className="metrics">
                    {metric(
                      'Feels like',
                      fmt(curr.apparent_temperature, unit),
                      <Thermometer size={23} />,
                      'Temperature comfort index'
                    )}
                    {metric(
                      'UV index',
                      numberText(hourly.uv_index[hourStart]),
                      <Sun size={23} />,
                      'Current estimated UV level'
                    )}
                    {metric(
                      'Visibility',
                      visfmt(hourly.visibility[hourStart], unit),
                      <Eye size={23} />,
                      'Approximate distance'
                    )}
                    {metric(
                      'Air quality',
                      aqIndex == null ? '—' : String(aqIndex),
                      <AirVent size={23} />,
                      quality.text
                    )}
                  </div>
                </div>
                <div className="bottom-grid">
                  <section className="card sun-card">
                    <div className="card-title">
                      <div>
                        <span className="kicker">DAYLIGHT</span>
                        <h2>Sunrise & sunset</h2>
                      </div>
                      <Sunrise size={19} />
                    </div>
                    <div className="sun-chart">
                      <span className="sun-beam" />
                      <span className="sun-sphere" />
                      <div>
                        <span>
                          <Sunrise size={18} />
                          <small>Sunrise</small>
                          <b>{tick(daily.sunrise[currentDay])}</b>
                        </span>
                        <span>
                          <Sunset size={18} />
                          <small>Sunset</small>
                          <b>{tick(daily.sunset[currentDay])}</b>
                        </span>
                      </div>
                    </div>
                  </section>
                  <section className="card condition-card">
                    <div className="card-title">
                      <div>
                        <span className="kicker">ATMOSPHERE</span>
                        <h2>Weather details</h2>
                      </div>
                      <Gauge size={19} />
                    </div>
                    {[
                      ['Dew point', fmt(hourly.dew_point_2m[hourStart], unit)],
                      [
                        'Air pressure',
                        unitValue(curr.surface_pressure,'pressure',prefs,unit).text,
                      ],
                      ['Cloud cover', numberText(curr.cloud_cover,'%')],
                      [
                        'Wind direction',
                        windDirection(curr.wind_direction_10m),
                      ],
                      ['Wind gusts', windfmt(curr.wind_gusts_10m, unit)],
                    ].map(([k, v]) => (
                      <div key={k}>
                        <span>{k}</span>
                        <b>{v}</b>
                      </div>
                    ))}
                  </section>
                  <section className="card air-brief">
                    <div className="card-title">
                      <div>
                        <span className="kicker">ENVIRONMENT</span>
                        <h2>Air quality · US AQI</h2>
                      </div>
                      <button onClick={() => setPage('air')}>
                        <ArrowRight size={19} />
                      </button>
                    </div>
                    <div className="aq-preview">
                      <strong style={{ color: quality.color }}>
                        {aqIndex ?? '—'}
                      </strong>
                      <span>
                        <b style={{ color: quality.color }}>{quality.text}</b>
                        <small>US AQI when available</small>
                      </span>
                    </div>
                    <div className="aq-bar">
                      <i
                        style={{
                          left:
                            Math.min(100, ((aqIndex ?? 0) / 300) * 100) + '%',
                        }}
                      />
                    </div>
                    <p>{quality.note}</p>
                  </section>
                </div></DashboardLayout>
              </>
            )}
            {wx && page === 'hourly' && (
              <>
                <div className="section-intro">
                  <div>
                    <span className="kicker">UP NEXT</span>
                    <h2>Every hour, in detail.</h2>
                    <p>
                      Forecast for {place.name}, shown in the location's local
                      time.
                    </p>
                  </div>
                  <div className="segment">
                    <button
                      className={hoursCount === 24 ? 'active' : ''}
                      onClick={() => setHoursCount(24)}
                    >
                      24 hours
                    </button>
                    <button
                      className={hoursCount === 48 ? 'active' : ''}
                      onClick={() => setHoursCount(48)}
                    >
                      48 hours
                    </button>
                  </div>
                </div>
                <section className="card trend">
                  <div className="card-title">
                    <div>
                      <span className="kicker">HOURLY TREND</span>
                      <h2>What to expect</h2>
                    </div>
                  </div>
                  <div className="chart-tabs">
                    {(
                      [
                        'Temperature',
                        'Rain chance',
                        'Wind speed',
                        'Humidity',
                      ] as const
                    ).map(v => (
                      <button
                        aria-pressed={chart===v} className={chart === v ? 'active' : ''}
                        onClick={() => setChart(v)}
                        key={v}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                  {chartView()}
                </section>
                <section className="card hour-list">
                  <div className="card-title">
                    <div>
                      <span className="kicker">TIMELINE</span>
                      <h2>Hourly conditions</h2>
                    </div>
                    <Clock3 size={20} />
                  </div>
                  <div className="hour-head">
                    <span>TIME</span>
                    <span>WEATHER</span>
                    <span>TEMP</span>
                    <span>RAIN</span>
                    <span>WIND</span>
                    <span>HUMIDITY</span>
                  </div>
                  {hours.map((h, i) => (
                    <div className="hour-row" key={h.time}>
                      <span>
                        <b>{i === 0 ? 'Now' : tick(h.time)}</b>
                        <small>{day(h.time)}</small>
                      </span>
                      <span>
                        <Icon code={h.code} size={22} />
                        <small>{weatherName(h.code)}</small>
                      </span>
                      <b>{fmt(h.temperature, unit)}</b>
                      <span className="blue">
                        <Droplets size={13} />
                        {numberText(h.rain,'%')}
                      </span>
                      <span>{windfmt(h.wind, unit)}</span>
                      <span>{numberText(h.humidity,'%')}</span>
                    </div>
                  ))}
                </section>
              </>
            )}
            {wx && daily && page === 'forecast' && (
              <>
                <div className="section-intro">
                  <div>
                    <span className="kicker">TWO-WEEK OUTLOOK</span>
                    <h2>Plan a little further.</h2>
                    <p>
                      Future forecasts grow less certain over longer time
                      horizons.
                    </p>
                  </div>
                </div>
                <div className="forecast-grid">
                  <section className="card">
                    <div className="card-title">
                      <div>
                        <span className="kicker">DAILY FORECAST</span>
                        <h2>14-day outlook</h2>
                      </div>
                      <CalendarDays size={19} />
                    </div>
                    {daily.time.slice(currentDay, currentDay+14).map((_, j) => dayRow(j + currentDay))}
                  </section>
                  <aside>
                    <section className="card forecast-detail">
                      <div className="card-title">
                        <div>
                          <span className="kicker">SELECTED DAY</span>
                          <h2>{day(daily.time[selectedDateIndex], true)}</h2>
                        </div>
                        <Icon
                          code={daily.weather_code[selectedDateIndex]}
                          size={30}
                        />
                      </div>
                      <div className="detail-temp">
                        {fmt(daily.temperature_2m_max[selectedDateIndex], unit)}
                        <small>High</small> /{' '}
                        {fmt(daily.temperature_2m_min[selectedDateIndex], unit)}
                        <small>Low</small>
                      </div>
                      <p>
                        {weatherName(daily.weather_code[selectedDateIndex])}
                      </p>
                      {[
                        [
                          'Rain chance',
                          numberText(daily.precipitation_probability_max[selectedDateIndex],'%'),
                        ],
                        [
                          'Rainfall',
                          unitValue(daily.precipitation_sum[selectedDateIndex],'rain',prefs,unit).text,
                        ],
                        [
                          'Max UV',
                          numberText(daily.uv_index_max[selectedDateIndex]),
                        ],
                        [
                          'Peak wind',
                          windfmt(
                            daily.wind_speed_10m_max[selectedDateIndex],
                            unit
                          ),
                        ],
                      ].map(([k, v]) => (
                        <div className="detail-row" key={k}>
                          <span>{k}</span>
                          <b>{v}</b>
                        </div>
                      ))}
                    </section>
                    <section className="card small-sun">
                      <h2>Daylight</h2>
                      <div>
                        <span>
                          <Sunrise size={20} />{' '}
                          {tick(daily.sunrise[selectedDateIndex])}
                        </span>
                        <span>
                          <Sunset size={20} />{' '}
                          {tick(daily.sunset[selectedDateIndex])}
                        </span>
                      </div>
                    </section>
                  </aside>
                </div>
              </>
            )}
            {page === 'map' && (
              <>
                <div className="section-intro">
                  <div>
                    <span className="kicker">PLACES & LOCATION</span>
                    <h2>Your weather map.</h2>
                    <p>
                      This interactive basemap does not include radar or
                      satellite weather layers.
                    </p>
                  </div>
                </div>
                <section className="card map-card">
                  <div className="card-title">
                    <div>
                      <span className="kicker">OPENSTREETMAP</span>
                      <h2>{place.name} and surroundings</h2>
                    </div>
                    <MapPin size={19} />
                  </div>
                  <WeatherMap place={place}/>
                  <div className="map-disclaimer">
                    <Info size={21} />
                    <p>
                      Map tiles come from OpenStreetMap. Real-time radar,
                      satellite animation and official alerts would require
                      additional licensed feeds. This map displays geographic
                      context only.
                    </p>
                  </div>
                  <button
                    className="primary"
                    onClick={() => setSearchOpen(true)}
                  >
                    <Search size={17} /> Explore another city
                  </button>
                </section>
              </>
            )}
            {page === 'air' && (
              <>{airUpdated&&<p className="air-source">Modeled US AQI · Retrieved {airUpdated} · Open-Meteo / CAMS</p>}
                <div className="section-intro">
                  <div>
                    <span className="kicker">BREATHING ROOM</span>
                    <h2>Air quality near you.</h2>
                    <p>
                      Modeled air conditions from Open-Meteo; estimates can
                      differ from nearby instruments.
                    </p>
                  </div>
                </div>
                <section className="air-banner card">
                  <div>
                    <span className="kicker">CURRENT AIR QUALITY</span>
                    <h2>{place.name}</h2>
                    <div className="air-large">
                      <strong style={{ color: quality.color }}>
                        {aqIndex ?? '—'}
                      </strong>
                      <span>
                        <b style={{ color: quality.color }}>{quality.text}</b>
                        <small>US AQI when available</small>
                      </span>
                    </div>
                    <p>{quality.note}</p>
                    {airError && <p>{airError}</p>}
                  </div>
                  <AirVent size={100} />
                </section>
                <div className="air-grid">
                  {metric(
                    'Fine particles PM2.5',
                    aq?.current?.pm2_5 == null
                      ? '—'
                      : aq.current.pm2_5 + ' µg/m³',
                    <Cloud size={23} />,
                    'Particles under 2.5µm'
                  )}
                  {metric(
                    'Particles PM10',
                    aq?.current?.pm10 == null
                      ? '—'
                      : aq.current.pm10 + ' µg/m³',
                    <Wind size={23} />,
                    'Particles under 10µm'
                  )}
                  {metric(
                    'Ozone',
                    aq?.current?.ozone == null
                      ? '—'
                      : aq.current.ozone + ' µg/m³',
                    <Sun size={23} />,
                    'Surface ozone concentration'
                  )}
                  {metric(
                    'Nitrogen dioxide',
                    aq?.current?.nitrogen_dioxide == null
                      ? '—'
                      : aq.current.nitrogen_dioxide + ' µg/m³',
                    <Gauge size={23} />,
                    'Estimated NO₂'
                  )}
                </div>
                <div className="air-notice">
                  <Info size={21} />
                  <p>
                    Modeled AQI estimates are not official public-health alerts.
                    Refer to local authorities for emergency air-quality
                    guidance.
                  </p>
                </div>
              </>
            )}
            {page === 'saved' && (
              <>
                <div className="section-intro">
                  <div>
                    <span className="kicker">YOUR CITIES</span>
                    <h2>Stay close to the places you love.</h2>
                    <p>
                      Switch forecasts instantly and compare latest live
                      temperatures.
                    </p>
                  </div>
                  <button
                    className="primary"
                    onClick={() => setSearchOpen(true)}
                  >
                    <Plus size={17} /> Add city
                  </button>
                </div>
                <div className="saved-grid">
                  {cities.length ? (
                    cities.map((p,index) => (
                      <div key={p.id} className="saved-card">
                        <div>
                          <MapPin size={20} /><span className="city-order"><button aria-label={'Move '+p.name+' up'} disabled={index===0} onClick={()=>moveCity(index,-1)}><ArrowUp size={15}/></button><button aria-label={'Move '+p.name+' down'} disabled={index===cities.length-1} onClick={()=>moveCity(index,1)}><ArrowDown size={15}/></button></span>
                          <button
                            aria-label={'Remove ' + p.name}
                            onClick={() => toggleCity(p)}
                          >
                            <Trash2 size={18} />
                          </button>
                        </div>
                        <button onClick={() => choose(p)}>
                          <h2>{p.name}</h2>
                          <p>
                            {p.admin}, {p.country}
                          </p>
                          <strong>
                            {cityTemps[p.id] === undefined
                              ? '—'
                              : fmt(cityTemps[p.id], unit)}
                          </strong>
                          <span>
                            View forecast <ArrowRight size={17} />
                          </span>
                        </button>
                      </div>
                    ))
                  ) : (
                    <div className="empty-saved">
                      No saved cities yet. Use search to add one.
                    </div>
                  )}
                </div>
              </>
            )}
            {(wx||aq) && (
              <footer className="footer">
                <span>
                  <i className="live-dot" /> {stale?'Saved forecast from ':'Forecast retrieved '}{updated} · <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">{forecastSource}</a>
                </span>
                <span><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">Map © OpenStreetMap</a> · AQ estimates: CAMS · Not an official alert service</span>
              </footer>
            )}
          </main>
        </div>
      </div>
      <nav className="mobile-nav" aria-label="Weather mobile navigation">
        {tabs
          .map(([id, name, Component]) => (
            <button
              key={id}
              className={page === id ? 'active' : ''}
              onClick={() => setPage(id)}
            >
              <Component size={21} />
              <small>
                {id === 'map'?'Map':id === 'today'
                  ? 'Today'
                  : id === 'forecast'
                    ? '14 Days'
                    : id === 'saved'
                      ? 'Saved'
                      : id === 'air'
                        ? 'Air'
                        : 'Hourly'}
              </small>
            </button>
          ))}
      </nav>
      {searchOpen && (
        <dialog
          ref={searchDialog}
          aria-label="Choose weather location"
          onCancel={e=>{e.preventDefault();setSearchOpen(false);}}
          className="overlay"
          onMouseDown={e => {
            if (e.target === e.currentTarget) setSearchOpen(false);
          }}
        >
          <section
            className="dialog"
          >
            <div className="dialog-head">
              <div>
                <span className="kicker">LOCATIONS WORLDWIDE</span>
                <h2>Where to?</h2>
              </div>
              <button aria-label="Close" onClick={() => setSearchOpen(false)}>
                <X size={22} />
              </button>
            </div>
            <label className="location-search-mode">Search by<select aria-label="Location search type" value={searchMode} onChange={e=>{setSearchMode(e.target.value);setResults([]);}}><option value="city">City or region</option><option value="address">Address or postcode</option></select></label>
            <label className="search-field">
              <Search size={21} />
              <input
                aria-label="Search city"
                value={searchText}
                autoFocus
                placeholder={searchMode==='address'?'Enter an address or postcode…':'Search city, region or country…'}
                onChange={e => setSearchText(e.target.value)}
              />
              {searching && <span className="mini-loader" />}
            </label>
            <button className="use-location" onClick={locate}>
              <LocateFixed size={18} /> Use my current location{' '}
              <ArrowRight size={16} />
            </button>
            <h3>
              {searchText.trim().length < 2
                ? 'SUGGESTED LOCATIONS'
                : 'SEARCH RESULTS'}
            </h3>
            {(searchText.trim().length < 2 ? suggestions : results).map(p => (
              <button key={p.id} className="result" onClick={() => choose(p)}>
                <MapPin size={20} />
                <span>
                  <b>{p.name}</b>
                  <small>
                    {[p.admin, p.country].filter(Boolean).join(' · ')}
                  </small>
                </span>
                <ChevronRight size={16} />
              </button>
            ))}
            {searchError && <p className="search-help">{searchError}</p>}
            {searchText.length >= 2 &&
              !results.length &&
              !searching &&
              !searchError && (
                <p className="search-help">
                  No matching locations found. Try a different spelling or search type.
                </p>
              )}
          </section>
        </dialog>
      )}
      {settings && (
        <dialog
          ref={settingsDialog}
          aria-label="Weather preferences"
          onCancel={e=>{e.preventDefault();setSettings(false);}}
          className="overlay"
          onMouseDown={e => {
            if (e.target === e.currentTarget) setSettings(false);
          }}
        >
          <section
            className="dialog prefs"
          >
            <div className="dialog-head">
              <div>
                <span className="kicker">PREFERENCES</span>
                <h2>Make weather yours.</h2>
              </div>
              <button aria-label="Close" onClick={() => setSettings(false)}>
                <X size={22} />
              </button>
            </div>
            <h3>Units</h3>
            <p>Temperature, wind speed and visibility.</p>
            <div className="options">
              <button
                aria-pressed={unit==='c'} className={unit === 'c' ? 'selected' : ''}
                onClick={() => setUnit('c')}
              >
                °C <small>Celsius · km/h</small>
              </button>
              <button
                aria-pressed={unit==='f'} className={unit === 'f' ? 'selected' : ''}
                onClick={() => setUnit('f')}
              >
                °F <small>Fahrenheit · mph</small>
              </button>
            </div>
            <h3>Appearance</h3>
            <p>Set your preferred dashboard theme.</p>
            <div className="options">
              <button
                aria-pressed={theme==='light'} className={theme === 'light' ? 'selected' : ''}
                onClick={() => setTheme('light')}
              >
                <Sun size={20} /> Light
              </button>
              <button
                aria-pressed={theme==='dark'} className={theme === 'dark' ? 'selected' : ''}
                onClick={() => setTheme('dark')}
              >
                <Moon size={20} /> Dark
              </button>
            </div>
            <h3>Privacy and data</h3>
            <p>
              Favorite cities and preferences are stored in this browser. You
              choose whether to share your device location. Weather, search and
              map requests use third-party public services.
            </p>
            <div className="weather-data-actions"><button onClick={()=>downloadSettings({place,cities,unit,theme},features)}><Download size={17}/>Export Weather settings</button><label><Upload size={17}/>Import Weather settings<input type="file" accept="application/json,.json" aria-label="Import Weather settings file" onChange={e=>{void importSettings(e.target.files?.[0]);e.target.value='';}}/></label></div>
            {importError&&<p role="alert">{importError}</p>}
            {importPreview&&<section className="import-review" role="region" aria-label="Review Weather import"><strong>Review before replacing settings</strong><p>{importPreview.cities.length} saved cities · {importPreview.place.name} · {importPreview.unit.toUpperCase()} · {importPreview.theme} theme. Applying replaces the current saved cities and preferences.</p><button onClick={()=>{setPlace(importPreview.place);setCities(importPreview.cities);setUnit(importPreview.unit);setTheme(importPreview.theme);if(importPreview.features){advancedBroken.current=false;setFeatures(importPreview.features);}setImportPreview(null);setMessage('Weather settings imported.');}}>Apply imported settings</button><button onClick={()=>setImportPreview(null)}>Cancel import</button></section>}
            <div className="weather-app-links">{links.workspace&&<><a href={links.workspace}>Bazaara Workspace <ArrowUpRight size={15}/></a><a href={new URL('/internet/weather/notes',links.workspace).href}>Earlier Workspace notes <ArrowUpRight size={15}/></a></>}{links.maps&&<a href={links.maps}>BMap <ArrowUpRight size={15}/></a>}</div>
            <div className="privacy">
              <ShieldCheck size={19} /> Location permission is optional
            </div>
          </section>
        </dialog>
      )}
      {message && (
        <div className="toast" role="status">
          <CheckCircle2 size={17} />
          {message}
        </div>
      )}
    </div>
  );
}

/* BAZAARA_PLATFORM_SYNC_ACCESS_V1 */
