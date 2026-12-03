'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Moon,
  Sun,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  BedDouble,
  CalendarDays,
  CarFront,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  CreditCard,
  Heart,
  HelpCircle,
  Hotel,
  MapPin,
  Menu,
  Minus,
  Plane,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  Ticket,
  Trash2,
  UserRound,
  UsersRound,
  Wifi,
  Waves,
  Coffee,
  ParkingCircle,
  Utensils,
  X,
  Clock3,
  Luggage,
  Globe2,
  Bell,
  Phone,
  Mail,
  Bookmark,
  ReceiptText,
  Send,
  RotateCcw,
  CircleAlert,
  ArrowUpRight,
} from 'lucide-react';
import {appURL} from '../../../packages/internet-ui/src/expanded/core.mjs';
import {tripWeatherURL} from '../../../packages/internet-ui/src/weather-handoff.mjs';
import {dateOffset,nightCount,connectedURL as resolveConnectedURL,dateError,quoteFor as totalFor,priceCeiling,exportData,parseImport,calendarFor,type Reservation,type Preferences,type BookingNote} from '../lib/booking.mjs';
import useBookingData from './useBookingData';
import BookingAccount from './BookingAccount';
import BookingNotes from './BookingNotes';
import {download} from '../lib/download';

type Category = 'stays' | 'flights' | 'cars' | 'experiences';
type Page = 'explore' | 'saved' | 'trips' | 'profile';
type Listing = {
  id: string;
  category: Category;
  name: string;
  city: string;
  country: string;
  type: string;
  price: number;
  rating: number;
  reviews: number;
  photo: string;
  badge?: string;
  description: string;
  amenities: string[];
  subtitle: string;
};
type Modal = 'details' | 'checkout' | 'confirmed' | 'cancel' | null;

const P = (id: string) =>
  '/booking-photos/' + id + '.jpg';
const listings: Listing[] = [
  {
    id: 's1',
    category: 'stays',
    name: 'The Eko Pearl Residence',
    city: 'Lagos',
    country: 'Nigeria',
    type: 'Luxury apartment',
    price: 142,
    rating: 4.92,
    reviews: 328,
    photo: P('photo-1542314831-068cd1dbfeeb'),
    badge: 'Guest favourite',
    subtitle: 'Victoria Island · Waterfront',
    description:
      'A beautifully considered waterfront escape with airy suites, beautiful interiors and a city-meets-ocean atmosphere. Ideal for a long weekend of exploring Lagos.',
    amenities: ['Wi-Fi', 'Pool', 'Breakfast', 'Parking'],
  },
  {
    id: 's2',
    category: 'stays',
    name: 'Cape Azure Boutique Hotel',
    city: 'Cape Town',
    country: 'South Africa',
    type: 'Boutique hotel',
    price: 185,
    rating: 4.98,
    reviews: 512,
    photo: P('photo-1571896349842-33c89424de2d'),
    badge: 'Rare find',
    subtitle: 'Camps Bay · Ocean views',
    description:
      'Wake up to sunlit coastal views, contemporary rooms and beautiful seaside dining minutes from Cape Town’s best beaches.',
    amenities: ['Ocean view', 'Pool', 'Breakfast', 'Spa'],
  },
  {
    id: 's3',
    category: 'stays',
    name: 'Maison Lumière Paris',
    city: 'Paris',
    country: 'France',
    type: 'Design hotel',
    price: 228,
    rating: 4.89,
    reviews: 286,
    photo: P('photo-1566073771259-6a8506099945'),
    badge: 'Design pick',
    subtitle: 'Le Marais · Central location',
    description:
      'Timeless Parisian style meets thoughtful modern comfort, with charming rooms and an unbeatable neighborhood for discovering the city.',
    amenities: ['Wi-Fi', 'Breakfast', 'City centre', 'Concierge'],
  },
  {
    id: 's4',
    category: 'stays',
    name: 'The Palm Courtyard',
    city: 'Dubai',
    country: 'UAE',
    type: 'Premium resort',
    price: 265,
    rating: 4.95,
    reviews: 741,
    photo: P('photo-1582719508461-905c673771fd'),
    badge: 'Top rated',
    subtitle: 'Palm Jumeirah · Beachfront',
    description:
      'Unwind in a tranquil resort with striking architecture, warm hospitality and memorable sunsets beside the Arabian Gulf.',
    amenities: ['Private beach', 'Pool', 'Spa', 'Gym'],
  },
  {
    id: 's5',
    category: 'stays',
    name: 'Accra Garden House',
    city: 'Accra',
    country: 'Ghana',
    type: 'Modern guesthouse',
    price: 86,
    rating: 4.87,
    reviews: 194,
    photo: P('photo-1611892440504-42a792e24d32'),
    badge: 'Great value',
    subtitle: 'East Legon · Garden terrace',
    description:
      'A relaxed stay with serene garden spaces, warm rooms and easy access to local cafés, galleries and restaurants.',
    amenities: ['Wi-Fi', 'Garden', 'Parking', 'Kitchen'],
  },
  {
    id: 's6',
    category: 'stays',
    name: 'The Kensington Edit',
    city: 'London',
    country: 'United Kingdom',
    type: 'Boutique suite',
    price: 216,
    rating: 4.91,
    reviews: 403,
    photo: P('photo-1564501049412-61c2a3083791'),
    subtitle: 'Kensington · Walkable',
    description:
      'Refined interiors, soft natural light and a welcoming retreat for discovering London’s museums, shops and picturesque streets.',
    amenities: ['Wi-Fi', 'City centre', 'Breakfast', 'Workspace'],
  },
  {
    id: 's7',
    category: 'stays',
    name: 'Abuja Hills Retreat',
    city: 'Abuja',
    country: 'Nigeria',
    type: 'Urban retreat',
    price: 98,
    rating: 4.85,
    reviews: 170,
    photo: P('photo-1590490360182-c33d57733427'),
    subtitle: 'Maitama · Quiet location',
    description:
      'Spacious, contemporary accommodation with restful bedrooms, inviting lounges and convenient access to the capital.',
    amenities: ['Wi-Fi', 'Gym', 'Parking', 'Breakfast'],
  },
  {
    id: 's8',
    category: 'stays',
    name: 'Kigali Skyline Suites',
    city: 'Kigali',
    country: 'Rwanda',
    type: 'Serviced apartment',
    price: 122,
    rating: 4.94,
    reviews: 231,
    photo: P('photo-1551882547-ff40c63fe5fa'),
    badge: 'Guest favourite',
    subtitle: 'Kiyovu · City skyline',
    description:
      'Minimalist elegance and lush city vistas combine at this comfortable base for business or weekend travel.',
    amenities: ['Wi-Fi', 'Kitchen', 'Pool', 'Workspace'],
  },
  {
    id: 's9',
    category: 'stays',
    name: 'Amalfi Coast Hideaway',
    city: 'Amalfi',
    country: 'Italy',
    type: 'Coastal villa',
    price: 295,
    rating: 4.97,
    reviews: 342,
    photo: P('photo-1520250497591-112f2f40a3f4'),
    badge: 'Rare find',
    subtitle: 'Amalfi Coast · Sea view',
    description:
      'Terraced gardens, sun-washed architecture and a remarkable coastal setting make for a memorable Italian escape.',
    amenities: ['Ocean view', 'Pool', 'Breakfast', 'Terrace'],
  },
  {
    id: 'f1',
    category: 'flights',
    name: 'Lagos → London',
    city: 'London',
    country: 'United Kingdom',
    type: 'Sample round-trip flight',
    price: 690,
    rating: 4.8,
    reviews: 125,
    photo: P('photo-1436491865332-7a61a109cc05'),
    badge: 'Popular route',
    subtitle: 'LOS · LHR · Economy',
    description:
      'Explore a sample itinerary from Lagos to London. Price and route details are illustrative, not airline inventory.',
    amenities: ['Round trip', 'Economy', '1 checked bag', 'Flexible dates'],
  },
  {
    id: 'f2',
    category: 'flights',
    name: 'Accra → Dubai',
    city: 'Dubai',
    country: 'UAE',
    type: 'Sample round-trip flight',
    price: 620,
    rating: 4.7,
    reviews: 91,
    photo: P('photo-1488085061387-422e29b40080'),
    subtitle: 'ACC · DXB · Economy',
    description:
      'A sample flight idea between Accra and Dubai to explore the experience of booking a journey.',
    amenities: ['Round trip', 'Economy', '1 checked bag', 'Direct route idea'],
  },
  {
    id: 'f3',
    category: 'flights',
    name: 'Abuja → Cape Town',
    city: 'Cape Town',
    country: 'South Africa',
    type: 'Sample round-trip flight',
    price: 560,
    rating: 4.8,
    reviews: 76,
    photo: P('photo-1474302770737-173ee21bab63'),
    subtitle: 'ABV · CPT · Economy',
    description:
      'Discover a simulated itinerary from Abuja to Cape Town. Actual flights and prices require a live provider.',
    amenities: ['Round trip', 'Economy', 'Flexible dates', 'Digital itinerary'],
  },
  {
    id: 'c1',
    category: 'cars',
    name: 'City compact · Lagos',
    city: 'Lagos',
    country: 'Nigeria',
    type: 'Compact rental',
    price: 48,
    rating: 4.86,
    reviews: 211,
    photo: P('photo-1503376780353-7e6692767b70'),
    badge: 'Easy pickup',
    subtitle: 'Lagos · Automatic · 4 seats',
    description:
      'A nimble compact car concept for easy city exploration, including flexible simulated pickup and drop-off dates.',
    amenities: ['Automatic', '4 seats', 'A/C', 'Unlimited mileage'],
  },
  {
    id: 'c2',
    category: 'cars',
    name: 'Premium SUV · Dubai',
    city: 'Dubai',
    country: 'UAE',
    type: 'SUV rental',
    price: 112,
    rating: 4.93,
    reviews: 165,
    photo: P('photo-1549317661-bd32c8ce0db2'),
    badge: 'Premium pick',
    subtitle: 'Dubai · Automatic · 5 seats',
    description:
      'Comfort and flexibility for city drives and day trips, represented as a rental booking demo.',
    amenities: ['Automatic', '5 seats', 'A/C', 'Premium comfort'],
  },
  {
    id: 'c3',
    category: 'cars',
    name: 'Urban electric · London',
    city: 'London',
    country: 'United Kingdom',
    type: 'Electric rental',
    price: 82,
    rating: 4.88,
    reviews: 99,
    photo: P('photo-1560958089-b8a1929cea89'),
    subtitle: 'London · Electric · 5 seats',
    description:
      'A streamlined electric rental experience for exploring the city on your own terms.',
    amenities: ['Electric', '5 seats', 'Automatic', 'Navigation'],
  },
  {
    id: 'e1',
    category: 'experiences',
    name: 'Lagos art & culture walk',
    city: 'Lagos',
    country: 'Nigeria',
    type: 'Guided experience',
    price: 42,
    rating: 4.96,
    reviews: 287,
    photo: P('photo-1489396160838-2c8501e3a2ac'),
    badge: 'Local favourite',
    subtitle: '3 hours · Small group',
    description:
      'A demo guided walk designed around galleries, markets and stories from Lagos’s vibrant creative scene.',
    amenities: ['Local guide', 'Small group', '3 hours', 'English'],
  },
  {
    id: 'e2',
    category: 'experiences',
    name: 'Cape Town coastal sunset',
    city: 'Cape Town',
    country: 'South Africa',
    type: 'Outdoor experience',
    price: 55,
    rating: 4.98,
    reviews: 348,
    photo: P('photo-1500534623283-312aade485b7'),
    badge: 'Most loved',
    subtitle: '2 hours · Outdoor',
    description:
      'A scenic sunset discovery experience inspired by Cape Town’s incredible coastal landscapes.',
    amenities: ['Scenic views', 'Local guide', '2 hours', 'Small group'],
  },
  {
    id: 'e3',
    category: 'experiences',
    name: 'Paris pastry trail',
    city: 'Paris',
    country: 'France',
    type: 'Food experience',
    price: 68,
    rating: 4.92,
    reviews: 184,
    photo: P('photo-1509440159596-0249088772ff'),
    subtitle: '2.5 hours · Food & drink',
    description:
      'Explore an imagined pastry tasting walk through charming Parisian streets and artisan bakeries.',
    amenities: ['Tastings', 'Local guide', 'Small group', '2.5 hours'],
  },
  {
    id: 'e4',
    category: 'experiences',
    name: 'Dubai desert discovery',
    city: 'Dubai',
    country: 'UAE',
    type: 'Outdoor experience',
    price: 96,
    rating: 4.94,
    reviews: 412,
    photo: P('photo-1509316785289-025f5b846b35'),
    subtitle: 'Half day · Outdoors',
    description:
      'A sample desert adventure listing showcasing how activities and tickets could work in Booking.',
    amenities: ['Desert views', 'Guide', 'Half day', 'Group option'],
  },
];

const categoryOptions = [
  { id: 'stays' as Category, label: 'Stays', icon: BedDouble },
  { id: 'flights' as Category, label: 'Flights', icon: Plane },
  { id: 'cars' as Category, label: 'Car rentals', icon: CarFront },
  { id: 'experiences' as Category, label: 'Experiences', icon: Compass },
];

const places = [
  {
    city: 'Lagos',
    country: 'Nigeria',
    image: P('photo-1489396160838-2c8501e3a2ac'),
    stays: 'City escapes',
  },
  {
    city: 'Cape Town',
    country: 'South Africa',
    image: P('photo-1580060839134-75a5edca2e99'),
    stays: 'Coastal discoveries',
  },
  {
    city: 'Dubai',
    country: 'UAE',
    image: P('photo-1512453979798-5ea266f8880c'),
    stays: 'Modern luxury',
  },
  {
    city: 'Paris',
    country: 'France',
    image: P('photo-1502602898657-3e91760cbb34'),
    stays: 'Romantic streets',
  },
  {
    city: 'London',
    country: 'United Kingdom',
    image: P('photo-1513635269975-59663e0ac1ad'),
    stays: 'Culture & classics',
  },
];

function connectedURL(key:string){
  let configured={};try{configured=JSON.parse(process.env.NEXT_PUBLIC_BAZAARA_APP_URLS||'{}');}catch{}
  return resolveConnectedURL(key,window.location,configured);
}
function tripWeather(city:string,country:string,date:string){if(typeof window==='undefined')return '';let configured={};try{configured=JSON.parse(process.env.NEXT_PUBLIC_BAZAARA_APP_URLS||'{}');}catch{}const url=appURL('weather',window.location,configured);return url?tripWeatherURL(url,city,country,date):'';}
function prettyDate(date: string) {
  return date
    ? new Date(date + 'T12:00:00').toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : 'Choose date';
}
function money(value: number) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}
function ListingCard({item,favorites,toggleFavorite,openDetails}:{item:Listing;favorites:string[];toggleFavorite:(id:string)=>void;openDetails:(item:Listing)=>void}) {
    const active = favorites.includes(item.id);
    return (
      <article className="listing-card">
        <div className="listing-picture">
          <button
            type="button"
            className="picture-click"
            aria-label={'View ' + item.name}
            onClick={() => openDetails(item)}
          >
            <img src={item.photo} alt={item.name} loading="lazy" />
          </button>
          {item.badge && (
            <span className="image-badge">
              <Sparkles size={13} /> {item.badge}
            </span>
          )}
          <button
            type="button"
            className={'favorite-btn' + (active ? ' on' : '')}
            title={active ? 'Remove from saved' : 'Save for later'}
            aria-label={(active ? 'Remove ' : 'Save ') + item.name}
            onClick={() => toggleFavorite(item.id)}
          >
            <Heart size={19} fill={active ? 'currentColor' : 'none'} />
          </button>
        </div>
        <div className="listing-meta">
          <div className="listing-location">
            <MapPin size={13} /> {item.city}, {item.country}
          </div>
          <div className="listing-rating">
            <Star size={13} fill="currentColor" /> {item.rating.toFixed(2)}{' '}
            <span>({item.reviews})</span>
          </div>
        </div>
        <button
          type="button"
          className="listing-title"
          onClick={() => openDetails(item)}
        >
          {item.name}
        </button>
        <p className="listing-subtitle">{item.subtitle}</p>
        <div className="card-bottom">
          <div>
            <strong>{money(item.price)}</strong>{' '}
            <span>
              /{' '}
              {item.category === 'stays'
                ? 'night'
                : item.category === 'cars'
                  ? 'day'
                  : item.category === 'flights'
                    ? 'traveler'
                    : 'person'}
            </span>
          </div>
          <button
            type="button"
            className="round-arrow"
            aria-label={'View details for ' + item.name}
            onClick={() => openDetails(item)}
          >
            <ArrowUpRight size={18} />
          </button>
        </div>
      </article>
    );
  }

export default function BookingApp() {
  function readRoute(){const [p,c]=window.location.hash.slice(1).split('/');return {page:(['explore','saved','trips','profile'].includes(p)?p:'explore') as Page,category:(['stays','flights','cars','experiences'].includes(c)?c:'stays') as Category};}
  const [initialRoute]=useState(readRoute);
  const [theme,setTheme]=useState<'light'|'dark'>(()=>{try{return localStorage.getItem('bazaara.booking.theme.v1')==='dark'?'dark':'light';}catch{return 'light';}});
  function toggleTheme(){const next=theme==='dark'?'light':'dark';setTheme(next);try{localStorage.setItem('bazaara.booking.theme.v1',next);}catch{}}
  const [category, setCategory] = useState<Category>(initialRoute.category);
  const [page, setPage] = useState<Page>(initialRoute.page);
  const [queryInput, setQueryInput] = useState('');
  const [query, setQuery] = useState('');
  const [checkin, setCheckin] = useState(dateOffset(14));
  const [checkout, setCheckout] = useState(dateOffset(17));
  const [travelers, setTravelers] = useState(2);
  const [rooms, setRooms] = useState(1);
  const [guestPopup, setGuestPopup] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [minRating, setMinRating] = useState(0);
  const [maxPrice, setMaxPrice] = useState(priceCeiling(listings,initialRoute.category));
  const [typeFilter, setTypeFilter] = useState('All types');
  const [sort, setSort] = useState('Recommended');
  const [searchError, setSearchError] = useState('');
  const vault=useBookingData();
  const {favorites,reservations,preferences,notes}=vault.data;
  const setFavorites=(action:React.SetStateAction<string[]>)=>vault.update('favorites',action);
  const setReservations=(action:React.SetStateAction<Reservation[]>)=>vault.update('reservations',action);
  const setPreferences=(action:React.SetStateAction<Preferences>)=>vault.update('preferences',action);
  const setNotes=(action:React.SetStateAction<BookingNote[]>)=>vault.update('notes',action);
  const storageError=vault.error;
  const [profileDraft, setProfileDraft] = useState<Preferences>(preferences);
  const [profileNotice, setProfileNotice] = useState('');
  const [modal, setModal] = useState<Modal>(null);
  const [selected, setSelected] = useState<Listing | null>(null);
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [bookingName, setBookingName] = useState('');
  const [bookingEmail, setBookingEmail] = useState('');
  const [bookingError, setBookingError] = useState('');
  const [specialRequests,setSpecialRequests]=useState('');
  const [tripSearch,setTripSearch]=useState('');
  const [tripFilter,setTripFilter]=useState('all');
  const [dataNotice,setDataNotice]=useState('');
  const [importPreview,setImportPreview]=useState<ReturnType<typeof parseImport>|null>(null);
  const dialogRef=useRef<HTMLDialogElement>(null);
  const importRef=useRef<HTMLInputElement>(null);
  const [lastConfirmation, setLastConfirmation] = useState('');
  const [activeCategoryNotice, setActiveCategoryNotice] = useState('');

  useEffect(()=>{setProfileDraft(preferences);},[preferences.name,preferences.email,preferences.notifications]);
  useEffect(()=>{setModal(null);setSelected(null);setCancelId(null);setBookingName('');setBookingEmail('');setSpecialRequests('');setImportPreview(null);setDataNotice('');setProfileNotice('');},[vault.scope]);

  useEffect(()=>{
    const sync=()=>{const next=readRoute();setPage(next.page);setCategory(next.category);setMaxPrice(priceCeiling(listings,next.category));setTypeFilter('All types');setMinRating(0);setModal(null);setFilterOpen(false);setGuestPopup(false);};
    window.addEventListener('popstate',sync);window.addEventListener('hashchange',sync);
    return()=>{window.removeEventListener('popstate',sync);window.removeEventListener('hashchange',sync);};
  },[]);
  useEffect(()=>{
    document.title='Bazaara Booking · '+({explore:'Explore',saved:'Saved',trips:'My trips',profile:'Your profile'}[page]);
  },[page]);
  useEffect(()=>{
    if(!modal)return;
    const dialog=dialogRef.current;if(!dialog)return;
    const previousOverflow=document.body.style.overflow;
    document.body.style.overflow='hidden';dialog.showModal();
    return()=>{dialog.close();document.body.style.overflow=previousOverflow;};
  },[modal]);
  useEffect(()=>{
    const onKey=(event:KeyboardEvent)=>{if(event.key==='Escape'){setGuestPopup(false);setFilterOpen(false);}};
    window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey);
  },[]);
  function pushRoute(next:Page,nextCategory=category){window.history.pushState(null,'','#'+next+'/'+nextCategory);}
  const filtered = useMemo(() => {
    let results = listings.filter(listing => listing.category === category);
    if (query.trim()) {
      const term = query.trim().toLowerCase();
      results = results.filter(listing =>
        [
          listing.name,
          listing.city,
          listing.country,
          listing.type,
          listing.subtitle,
        ]
          .join(' ')
          .toLowerCase()
          .includes(term)
      );
    }
    results = results.filter(
      listing => listing.price <= maxPrice && listing.rating >= minRating
    );
    if (typeFilter !== 'All types')
      results = results.filter(listing => listing.type === typeFilter);
    const order = [...results];
    if (sort === 'Price: low to high') order.sort((a, b) => a.price - b.price);
    if (sort === 'Price: high to low') order.sort((a, b) => b.price - a.price);
    if (sort === 'Top rated') order.sort((a, b) => b.rating - a.rating);
    return order;
  }, [category, query, maxPrice, minRating, typeFilter, sort]);

  const types = [
    'All types',
    ...new Set(listings.filter(l => l.category === category).map(l => l.type)),
  ];
  const savedItems = listings.filter(l => favorites.includes(l.id));
  const currentCounts = {
    saved: favorites.length,
    trips: reservations.filter(r => r.status === 'confirmed' && r.checkout >= dateOffset(0)).length,
  };
  const currentDateError=dateError(category,checkin,checkout);
  const isDateValid=!currentDateError;
  const maxPriceLimit=priceCeiling(listings,category);
  const selectedQuote=selected?totalFor(selected,checkin,checkout,travelers,rooms):null;
  const visibleReservations=reservations.filter(r=>{const item=listings.find(l=>l.id===r.listingId);return (!tripSearch.trim()||[r.id,item?.name,item?.city,r.name].join(' ').toLowerCase().includes(tripSearch.toLowerCase()))&&(tripFilter==='all'||tripFilter==='cancelled'&&r.status==='cancelled'||tripFilter==='upcoming'&&r.status==='confirmed'&&r.checkout>=dateOffset(0)||tripFilter==='past'&&r.status==='confirmed'&&r.checkout<dateOffset(0));});
  const productLabel =
    category === 'stays'
      ? 'night'
      : category === 'cars'
        ? 'day'
        : category === 'flights'
          ? 'traveler'
          : 'person';
  const headerTitle = {
    stays: 'Find your kind of somewhere.',
    flights: 'The world is yours to explore.',
    cars: 'Your journey, your own way.',
    experiences: 'Make every moment count.',
  }[category];
  const headerSubtitle = {
    stays:
      'Discover beautiful places, unforgettable stays and destinations worth getting lost in.',
    flights:
      'Explore inspiring flight ideas for wherever your next adventure takes you.',
    cars: 'Discover the freedom of the open road with our curated rental ideas.',
    experiences:
      'Find extraordinary things to see, taste and do around the world.',
  }[category];

  function categorySwitch(next: Category) {
    pushRoute('explore',next);
    setGuestPopup(false);setFilterOpen(false);
    setCategory(next);
    setPage('explore');
    setQuery('');
    setQueryInput('');
    setTypeFilter('All types');
    setMaxPrice(priceCeiling(listings,next));
    setMinRating(0);
    setSort('Recommended');
    setSearchError('');
    setActiveCategoryNotice(
      next === 'stays'
        ? ''
        : 'Illustrative listings only — no live provider availability or payments.'
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function navTo(next: Page) {
    pushRoute(next);
    if(next==='profile')setProfileDraft(preferences);
    setPage(next);
    setModal(null);
    setGuestPopup(false);
    setFilterOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function submitSearch(event?: React.FormEvent) {
    event?.preventDefault();
    if (!isDateValid) {
      setSearchError(
        currentDateError
      );
      return;
    }
    setQuery(queryInput.trim());
    setSearchError('');
    pushRoute('explore');
    setPage('explore');
    setGuestPopup(false);
    document
      .getElementById('results')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function choosePlace(city: string) {
    setQueryInput(city);
    setQuery(city);
    setPage('explore');
    window.setTimeout(
      () =>
        document
          .getElementById('results')
          ?.scrollIntoView({ behavior: 'smooth' }),
      60
    );
  }
  function clearFilters() {
    setMaxPrice(priceCeiling(listings,category));
    setMinRating(0);
    setTypeFilter('All types');
    setSort('Recommended');
    setQuery('');
    setQueryInput('');
    setSearchError('');
  }
  function toggleFavorite(id: string) {
    setFavorites(previous =>
      previous.includes(id)
        ? previous.filter(existing => existing !== id)
        : [...previous, id]
    );
  }
  function openDetails(item: Listing) {
    setSelected(item);
    setModal('details');
  }
  function openCheckout(item: Listing) {
    setSelected(item);
    setBookingName(preferences.name === 'Explorer' ? '' : preferences.name);
    setBookingEmail(preferences.email);
    setSpecialRequests('');
    setBookingError('');
    setModal('checkout');
  }
  function reserve(event: React.FormEvent) {
    event.preventDefault();
    if (!selected) return;
    if (dateError(selected.category,checkin,checkout)||!selectedQuote?.valid) {
      setBookingError(dateError(selected.category,checkin,checkout)||'Check the traveler and room counts before continuing.');
      return;
    }
    if (bookingName.trim().length < 2) {
      setBookingError('Enter the guest’s full name (at least 2 characters).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(bookingEmail.trim())) {
      setBookingError('Enter a valid email address.');
      return;
    }
    const record: Reservation = {
      id: 'BZ-' + crypto.randomUUID(),
      listingId: selected.id,
      category: selected.category,
      name: bookingName.trim(),
      email: bookingEmail.trim(),
      checkin,
      checkout:selected.category==='experiences'?checkin:checkout,
      guests: travelers,
      rooms:selected.category==='stays'?rooms:1,
      specialRequests:specialRequests.trim(),
      total: totalFor(selected, checkin, checkout, travelers, rooms).total,
      status: 'confirmed',
      bookedAt: new Date().toISOString(),
    };
    if(!setReservations(previous => [record, ...previous])){setBookingError('The reservation could not be added. You can keep up to 500 demo reservations.');return;}
    setLastConfirmation(record.id);
    setBookingError('');
    setModal('confirmed');
  }
  function requestCancel(id: string) {
    setCancelId(id);
    setModal('cancel');
  }
  function confirmCancel() {
    if (cancelId)
      setReservations(previous =>
        previous.map(r =>
          r.id === cancelId ? { ...r, status: 'cancelled' } : r
        )
      );
    setModal(null);
    setCancelId(null);
  }
  function saveProfile(event: React.FormEvent) {
    event.preventDefault();
    if (!profileDraft.name.trim()) {
      setProfileNotice('Enter a name to save your profile.');
      return;
    }
    if (
      profileDraft.email &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profileDraft.email)
    ) {
      setProfileNotice('Enter a valid email address.');
      return;
    }
    const saved=setPreferences({
      ...profileDraft,
      name: profileDraft.name.trim(),
      email: profileDraft.email.trim(),
    });
    if(saved)setProfileNotice(vault.user?'Preferences updated. Account synchronization status is shown below.':'Preferences updated on this device. Sign in with BazID for account synchronization and reminders.');
  }

  function PageHeader({
    eyebrow,
    title,
    subtitle,
  }: {
    eyebrow: string;
    title: string;
    subtitle: string;
  }) {
    return (
      <div className="section-heading page-heading">
        <div className="section-eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
    );
  }

  return (
    <div className={"booking-app "+theme} id="booking-root">
      <a className="booking-skip" href="#booking-main">Skip to main content</a>
      <div className="announcement">
        <Sparkles size={13} /> Curated journeys, better memories.{' '}
        <strong>Explore the world with Bazaara.</strong>
        <span className="announcement-demo">DEMO EXPERIENCE</span>
      </div>
      <header className="site-header">
        <div className="container header-inner">
          <button
            className="brand"
            type="button"
            onClick={() => navTo('explore')}
            aria-label="Bazaara Booking home"
          >
            <span className="brand-symbol">
              <span className="brand-shape-one" />
              <span className="brand-shape-two" />
            </span>
            <span className="brand-title">
              bazaara<span className="brand-dot">.</span>
              <small>booking</small>
            </span>
          </button>
          <nav className="header-navigation" aria-label="Main navigation"><a className="connected-booking-nav" href="/connected">Live bookings ↗</a>
            <button
              className={page === 'explore' ? 'nav-active' : ''}
              onClick={() => navTo('explore')}
            >
              Explore
            </button>
            <button
              className={page === 'saved' ? 'nav-active' : ''}
              onClick={() => navTo('saved')}
            >
              Saved{' '}
              {currentCounts.saved > 0 && (
                <span className="tiny-count">{currentCounts.saved}</span>
              )}
            </button>
            <button
              className={page === 'trips' ? 'nav-active' : ''}
              onClick={() => navTo('trips')}
            >
              My trips
            </button>
          </nav>
          <div className="header-tools">
            <button type="button" className="theme-toggle" aria-label={theme==='dark'?'Switch to light theme':'Switch to dark theme'} onClick={toggleTheme}>{theme==='dark'?<Sun size={18}/>:<Moon size={18}/>}</button>
            {connectedURL('workspace')&&<a className="workspace-link" href={connectedURL('workspace')} title="Bazaara Workspace">All apps <ArrowUpRight size={14}/></a>}
            <span className="currency-pill">
              <Globe2 size={15} /> USD
            </span>
            <button
              className="help-btn"
              type="button"
              onClick={() =>
                document
                  .getElementById('footer-faq')
                  ?.scrollIntoView({ behavior: 'smooth' })
              }
            >
              <HelpCircle size={18} />
              <span>Help</span>
            </button>
            <button
              type="button"
              className={'avatar-btn' + (page === 'profile' ? ' selected' : '')}
              onClick={() => navTo('profile')}
              aria-label="Your profile"
            >
              {preferences.name.charAt(0).toUpperCase()}
            </button>
          </div>
        </div>
      </header>

      {storageError&&<div className="storage-notice container" role="status"><CircleAlert size={18}/><span>{storageError}</span><button type="button" onClick={()=>download(exportData({favorites,reservations,preferences,notes}),'bazaara-booking.json')}>Export data</button></div>}
      <main id="booking-main" tabIndex={-1}>
      {page === 'explore' && (
        <>
          <section className="hero-section">
            <div className="container hero-container">
              <div className="hero-copy">
                <span className="eyebrow-pill">
                  <span className="eyebrow-dot" /> THE WORLD, YOUR WAY
                </span>
                <h1>{headerTitle}</h1>
                <p>{headerSubtitle}</p>
                <div className="hero-proof">
                  <button type="button" onClick={()=>navTo('saved')}><Heart size={15}/> Saved ideas <ArrowUpRight size={14}/></button>
                  <button type="button" onClick={()=>navTo('trips')}><Luggage size={15}/> My trips <ArrowUpRight size={14}/></button>
                </div>
              </div>
              <div className="hero-visual">
                <div className="hero-photo">
                  <img
                    src={P('photo-1476514525535-07fb3b4ae5f1')}
                    alt="A boat on an Alpine lake surrounded by mountains"
                  />
                </div>
                <div className="hero-float-card">
                  <div className="float-icon">
                    <MapPin size={20} />
                  </div>
                  <div>
                    <strong>Go somewhere new</strong>
                    <small>Discover extraordinary places</small>
                  </div>
                  <ArrowUpRight size={18} />
                </div>
                <span className="hero-orbit orbit-one" />
                <span className="hero-orbit orbit-two" />
              </div>
            </div>
            <div className="hero-decoration decoration-one" />
            <div className="hero-decoration decoration-two" />
          </section>

          <div className="container search-shell">
            <div
              className="category-nav"
              role="tablist"
              aria-label="Booking categories"
              onKeyDown={event=>{const keys=['ArrowRight','ArrowLeft','Home','End'];if(!keys.includes(event.key))return;event.preventDefault();const next=event.key==='Home'?0:event.key==='End'?categoryOptions.length-1:(categoryOptions.findIndex(c=>c.id===category)+(event.key==='ArrowRight'?1:-1)+categoryOptions.length)%categoryOptions.length;categorySwitch(categoryOptions[next].id);document.getElementById('category-'+categoryOptions[next].id)?.focus();}}
            >
              {categoryOptions.map(({ id, label, icon: Icon }) => (
                <button
                  role="tab"
                  id={'category-'+id}
                  aria-controls="results"
                  tabIndex={category===id?0:-1}
                  aria-selected={category === id}
                  type="button"
                  key={id}
                  className={category === id ? 'category-active' : ''}
                  onClick={() => categorySwitch(id)}
                >
                  <Icon size={19} strokeWidth={category === id ? 2.4 : 1.9} />{' '}
                  {label}
                </button>
              ))}
            </div>
            <form className={"search-form"+(category==='experiences'?' single-date':'')} onSubmit={submitSearch}>
              <label className="search-field destination-field">
                <span className="field-icon">
                  <MapPin size={20} />
                </span>
                <span>
                  <small>WHERE TO?</small>
                  <input
                    aria-label="Destination"
                    value={queryInput}
                    placeholder="Where are you going?"
                    onChange={event => setQueryInput(event.target.value)}
                  />
                </span>
              </label>
              <label className="search-field">
                <span className="field-icon">
                  <CalendarDays size={20} />
                </span>
                <span>
                  <small>
                    {category === 'flights'
                      ? 'DEPARTURE'
                      : category === 'cars'
                        ? 'PICK-UP'
                        : category === 'experiences'
                          ? 'START DATE'
                          : 'CHECK-IN'}
                  </small>
                  <input
                    type="date"
                    aria-label="Start date"
                    min={dateOffset(0)}
                    value={checkin}
                    onChange={event => {
                      setCheckin(event.target.value);
                      setSearchError('');
                    }}
                  />
                </span>
              </label>
              {category!=='experiences'&&<label className="search-field">
                <span className="field-icon">
                  <CalendarDays size={20} />
                </span>
                <span>
                  <small>
                    {category === 'flights'
                      ? 'RETURN'
                      : category === 'cars'
                        ? 'DROP-OFF'
                        : 'CHECK-OUT'}
                  </small>
                  <input
                    type="date"
                    aria-label="End date"
                    min={checkin}
                    value={checkout}
                    onChange={event => {
                      setCheckout(event.target.value);
                      setSearchError('');
                    }}
                  />
                </span>
              </label>}
              <div className="search-field guest-field" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setGuestPopup(false);}}>
                <span className="field-icon">
                  <UsersRound size={20} />
                </span>
                <button
                  type="button"
                  className="guest-toggle"
                  aria-expanded={guestPopup}
                  onClick={() => setGuestPopup(!guestPopup)}
                >
                  <small>
                    {category === 'stays' ? 'GUESTS & ROOMS' : 'TRAVELERS'}
                  </small>
                  <span>
                    {travelers} {travelers === 1 ? 'traveler' : 'travelers'}
                    {category === 'stays'
                      ? ' · ' + rooms + (rooms === 1 ? ' room' : ' rooms')
                      : ''}
                  </span>
                </button>
                {guestPopup && (
                  <div className="guest-popover">
                    <strong>Who's coming?</strong>
                    <div className="counter-row">
                      <div>
                        <b>Travelers</b>
                        <small>Including adults</small>
                      </div>
                      <div className="counter">
                        <button
                          type="button"
                          aria-label="Remove traveler"
                          disabled={travelers <= 1}
                          onClick={() =>
                            setTravelers(Math.max(1, travelers - 1))
                          }
                        >
                          <Minus size={16} />
                        </button>
                        <span>{travelers}</span>
                        <button
                          type="button"
                          aria-label="Add traveler"
                          disabled={travelers >= 12}
                          onClick={() =>
                            setTravelers(Math.min(12, travelers + 1))
                          }
                        >
                          <Plus size={16} />
                        </button>
                      </div>
                    </div>
                    {category === 'stays' && (
                      <div className="counter-row">
                        <div>
                          <b>Rooms</b>
                          <small>Private rooms</small>
                        </div>
                        <div className="counter">
                          <button
                            type="button"
                            aria-label="Remove room"
                            disabled={rooms <= 1}
                            onClick={() => setRooms(Math.max(1, rooms - 1))}
                          >
                            <Minus size={16} />
                          </button>
                          <span>{rooms}</span>
                          <button
                            type="button"
                            aria-label="Add room"
                            disabled={rooms >= 6}
                            onClick={() => setRooms(Math.min(6, rooms + 1))}
                          >
                            <Plus size={16} />
                          </button>
                        </div>
                      </div>
                    )}
                    <button
                      type="button"
                      className="popover-done"
                      onClick={() => setGuestPopup(false)}
                    >
                      Done <Check size={15} />
                    </button>
                  </div>
                )}
              </div>
              <button type="submit" className="search-submit">
                <Search size={20} />
                <span>Search</span>
              </button>
            </form>
            {searchError && (
              <p className="form-error search-error" role="alert">
                <CircleAlert size={15} /> {searchError}
              </p>
            )}
            <div className="search-under">
              <ShieldCheck size={15} /> Explore freely. All listings and
              reservations in this preview are simulated — no payment required.
            </div>
          </div>

          <section className="container discover-section">
            <div className="section-heading">
              <div>
                <span className="section-eyebrow">THE PLACES WE LOVE</span>
                <h2>Where to next?</h2>
                <p>Inspiring destinations for your next great story.</p>
              </div>
              <span className="desktop-quiet">
                Explore the extraordinary <ArrowRight size={17} />
              </span>
            </div>
            <div className="destinations-grid">
              {places.map((place, index) => (
                <button
                  type="button"
                  key={place.city}
                  className={'destination-card destination-' + index}
                  onClick={() => choosePlace(place.city)}
                >
                  <img src={place.image} alt={place.city} loading="lazy" />
                  <span className="destination-shade" />
                  <span className="destination-content">
                    <span className="destination-hint">{place.stays}</span>
                    <strong>{place.city}</strong>
                    <small>{place.country}</small>
                  </span>
                  <span className="destination-arrow">
                    <ArrowUpRight size={17} />
                  </span>
                </button>
              ))}
            </div>
          </section>

          <section id="results" className="container browse-section" role="tabpanel" aria-labelledby={'category-'+category}>
            <div className="section-heading">
              <div>
                <span className="section-eyebrow">HANDPICKED FOR YOU</span>
                <h2>
                  {category === 'stays'
                    ? 'Stay somewhere special'
                    : category === 'flights'
                      ? 'Explore flight ideas'
                      : category === 'cars'
                        ? 'Find your perfect ride'
                        : 'Discover something unforgettable'}
                </h2>
                <p>
                  {query
                    ? 'Showing matches for ' + query + '.'
                    : 'Great places and memorable experiences, all in one place.'}
                </p>
              </div>
              <span className="results-count" aria-live="polite">
                {filtered.length} {filtered.length === 1 ? 'result' : 'results'}
              </span>
            </div>
            {activeCategoryNotice && (
              <div className="notice-banner">
                <CircleAlert size={17} /> {activeCategoryNotice}
              </div>
            )}
            <div className="browse-layout">
              <aside
                className={
                  'filter-sidebar' + (filterOpen ? ' filter-open' : '')
                }
              >
                <div className="filters-top">
                  <strong>
                    <SlidersHorizontal size={17} /> Filters
                  </strong>
                  <button type="button" onClick={clearFilters}>
                    Reset all
                  </button>
                </div>
                <div className="filter-group">
                  <h3>Price per {productLabel}</h3>
                  <div className="range-summary">
                    <span>Up to</span>
                    <strong>{money(maxPrice)}</strong>
                  </div>
                  <input
                    type="range"
                    aria-label="Maximum price"
                    min="40"
                    max={maxPriceLimit}
                    step="10"
                    value={maxPrice}
                    onChange={e => setMaxPrice(Number(e.target.value))}
                  />
                  <div className="range-labels">
                    <span>$40</span>
                    <span>{money(maxPriceLimit)}+</span>
                  </div>
                </div>
                <div className="filter-group">
                  <h3>Minimum rating</h3>
                  {[
                    { v: 0, t: 'Any rating' },
                    { v: 4.8, t: '4.8+ Exceptional' },
                    { v: 4.9, t: '4.9+ Outstanding' },
                  ].map(option => (
                    <label className="radio-line" key={option.v}>
                      <input
                        type="radio"
                        name="rating"
                        checked={minRating === option.v}
                        onChange={() => setMinRating(option.v)}
                      />
                      <span>{option.t}</span>
                    </label>
                  ))}
                </div>
                <div className="filter-group">
                  <h3>Property / listing type</h3>
                  {types.map(value => (
                    <label className="radio-line" key={value}>
                      <input
                        type="radio"
                        name="type"
                        checked={typeFilter === value}
                        onChange={() => setTypeFilter(value)}
                      />
                      <span>{value}</span>
                    </label>
                  ))}
                </div>
                <div className="filter-bottom">
                  <ShieldCheck size={17} />
                  <span>Transparent demo pricing. No hidden payment.</span>
                </div>
                <button
                  type="button"
                  className="mobile-apply"
                  onClick={() => setFilterOpen(false)}
                >
                  Show {filtered.length} results
                </button>
              </aside>
              <div className="browse-main">
                <div className="results-toolbar">
                  <button
                    className="mobile-filters"
                    type="button"
                    onClick={() => setFilterOpen(!filterOpen)}
                  >
                    <SlidersHorizontal size={17} /> Filters
                  </button>
                  <span className="showing-text">
                    Thoughtfully selected stays and ideas
                  </span>
                  <label className="sort-label">
                    Sort by{' '}
                    <select
                      aria-label="Sort listings"
                      value={sort}
                      onChange={event => setSort(event.target.value)}
                    >
                      <option>Recommended</option>
                      <option>Top rated</option>
                      <option>Price: low to high</option>
                      <option>Price: high to low</option>
                    </select>
                  </label>
                </div>
                {filtered.length ? (
                  <div className="listing-grid">
                    {filtered.map(item => (
                      <ListingCard key={item.id} item={item} favorites={favorites} toggleFavorite={toggleFavorite} openDetails={openDetails}/>
                    ))}
                  </div>
                ) : (
                  <div className="empty-state">
                    <div className="empty-graphic">
                      <Search size={30} />
                    </div>
                    <h3>No matches this time</h3>
                    <p>
                      Try another destination or clear the filters to explore
                      more ideas.
                    </p>
                    <button
                      className="primary-btn"
                      type="button"
                      onClick={clearFilters}
                    >
                      Clear filters <RotateCcw size={16} />
                    </button>
                  </div>
                )}
              </div>
            </div>
          </section>

          <section className="container why-section">
            <div className="why-copy">
              <span className="section-eyebrow">A BETTER WAY TO GET AWAY</span>
              <h2>
                Less searching.
                <br />
                <em>More exploring.</em>
              </h2>
              <p>
                From a quick weekend away to your next once-in-a-lifetime trip,
                keep all your ideas together in one beautiful space.
              </p>
              <div className="why-features">
                <div>
                  <span>
                    <Heart size={19} />
                  </span>
                  <strong>Save what you love</strong>
                  <small>Build your own shortlist in a tap.</small>
                </div>
                <div>
                  <span>
                    <CalendarDays size={19} />
                  </span>
                  <strong>All your plans, one place</strong>
                  <small>Keep your demo trip details organized.</small>
                </div>
                <div>
                  <span>
                    <ShieldCheck size={19} />
                  </span>
                  <strong>Explore confidently</strong>
                  <small>Clear pricing and no real payments in preview.</small>
                </div>
              </div>
            </div>
            <div className="why-image">
              <img
                src={P('photo-1476514525535-07fb3b4ae5f1')}
                alt="A calm blue mountain lake"
              />
              <div className="why-image-note">
                <Sparkles size={18} /> Travel looks good on you.
              </div>
            </div>
          </section>
        </>
      )}

      {page === 'saved' && (
        <section className="container inner-page">
          <PageHeader
            eyebrow="YOUR PERSONAL COLLECTION"
            title="Your saved places."
            subtitle="All the little places that caught your eye, kept together for later."
          />
          {savedItems.length ? (
            <>
              <div className="inner-toolbar">
                <span>
                  {savedItems.length} saved{' '}
                  {savedItems.length === 1 ? 'idea' : 'ideas'}
                </span>
                <button type="button" onClick={() => navTo('explore')}>
                  Discover more <ArrowRight size={16} />
                </button>
              </div>
              <div className="listing-grid saved-grid">
                {savedItems.map(item => (
                  <ListingCard key={item.id} item={item} favorites={favorites} toggleFavorite={toggleFavorite} openDetails={openDetails}/>
                ))}
              </div>
            </>
          ) : (
            <div className="empty-state tall">
              <div className="empty-graphic">
                <Heart size={31} />
              </div>
              <h3>Your wishlist is waiting</h3>
              <p>
                Tap the heart on any listing to save it here. Your favorites are
                kept on this device.
              </p>
              <button
                type="button"
                className="primary-btn"
                onClick={() => navTo('explore')}
              >
                Explore destinations <ArrowRight size={17} />
              </button>
            </div>
          )}
        </section>
      )}

      {page === 'trips' && (
        <section className="container inner-page">
          <PageHeader
            eyebrow="THE JOURNEY AHEAD"
            title="My trips."
            subtitle="Your plans, organised. Revisit your demo reservations and keep track of the adventures ahead."
          />
          {reservations.length ? (
            <>
              <div className="trips-summary">
                <div className="trips-summary-icon">
                  <Luggage size={21} />
                </div>
                <div>
                  <strong>
                    {currentCounts.trips} upcoming{' '}
                    {currentCounts.trips === 1 ? 'reservation' : 'reservations'}
                  </strong>
                  <small>{vault.user?'Demo reservations synchronize with this account.':'Demo reservations are stored on this device.'}</small>
                </div>
              </div>
              <div className="trip-toolbar"><label>Find a demo reservation<input type="search" value={tripSearch} onChange={e=>setTripSearch(e.target.value)} placeholder="Name, destination or reference"/></label><label>Reservation status<select aria-label="Reservation status" value={tripFilter} onChange={e=>setTripFilter(e.target.value)}><option value="all">All reservations</option><option value="upcoming">Upcoming</option><option value="past">Past</option><option value="cancelled">Cancelled</option></select></label></div>
              {!visibleReservations.length&&<p className="notes-empty">No demo reservations match your search.</p>}
              <div className="trips-list">
                {visibleReservations.map(booking => {
                  const item = listings.find(l => l.id === booking.listingId);
                  return (
                    <article
                      key={booking.id}
                      className={
                        'trip-card' +
                        (booking.status === 'cancelled'
                          ? ' trip-cancelled'
                          : '')
                      }
                    >
                      <img src={item?.photo} alt="" />
                      <div className="trip-info">
                        <span className={'status-pill ' + booking.status}>
                          {booking.status === 'confirmed' ? (
                            <CheckCircle2 size={13} />
                          ) : (
                            <X size={13} />
                          )}
                          {booking.status === 'confirmed'
                            ? 'Demo confirmed'
                            : 'Cancelled'}
                        </span>
                        <h3>{item?.name || 'Trip'}</h3>
                        <span className="trip-location">
                          <MapPin size={14} /> {item?.city}, {item?.country}
                        </span>
                        <div className="trip-metadata">
                          <span>
                            <CalendarDays size={14} />{' '}
                            {prettyDate(booking.checkin)} –{' '}
                            {prettyDate(booking.checkout)}
                          </span>
                          <span>
                            <UsersRound size={14} /> {booking.guests}{' '}
                            {booking.guests === 1 ? 'traveler' : 'travelers'}
                          </span>
                          {booking.category==='stays'&&<span><BedDouble size={14}/>{booking.rooms||1} {(booking.rooms||1)===1?'room':'rooms'}</span>}
                        </div>
                        {booking.specialRequests&&<p className="trip-requests">Request note: {booking.specialRequests}</p>}
                        <span className="trip-ref">
                          Reference: {booking.id}
                        </span>
                      </div>
                      <div className="trip-actions">
                        <strong>{money(booking.total)}</strong>
                        <small>Sample total · USD</small>
                        {item?.city&&<a className="trip-calendar" href={tripWeather(item.city,item.country,booking.checkin)} target="_blank" rel="noreferrer"><Sun size={14}/> Trip weather</a>}
                        {booking.status==='confirmed'&&<button type="button" className="trip-calendar" onClick={()=>download(calendarFor([{id:booking.id,title:'Demo: '+(item?.name||'Reservation'),start:booking.checkin,end:booking.checkout,location:[item?.city,item?.country].filter(Boolean).join(', '),description:'Demo reservation only. No booking placed or payment taken. Reference: '+booking.id}]),'bazaara-demo-reservation.ics','text/calendar')}><CalendarDays size={14}/> Calendar</button>}
                        {booking.status === 'confirmed' && (
                          <button
                            type="button"
                            className="cancel-trip"
                            onClick={() => requestCancel(booking.id)}
                          >
                            Cancel demo booking
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="empty-state tall">
              <div className="empty-graphic">
                <Luggage size={31} />
              </div>
              <h3>Adventures start here</h3>
              <p>
                When you create a demo reservation, the details will appear here
                for easy access.
              </p>
              <button
                type="button"
                className="primary-btn"
                onClick={() => navTo('explore')}
              >
                Find your next trip <ArrowRight size={17} />
              </button>
            </div>
          )}
          <BookingNotes key={vault.scope} notes={notes} onChange={setNotes} account={!!vault.user}/>
        </section>
      )}

      {page === 'profile' && (
        <section className="container inner-page profile-page">
          <PageHeader
            eyebrow="YOUR CORNER OF THE WORLD"
            title="Your account."
            subtitle="Make your travel space feel a little more like you."
          />
          <div className="profile-layout">
            <div className="profile-card identity-card">
              <div className="profile-avatar">
                {preferences.name.slice(0, 1).toUpperCase()}
              </div>
              <h2>{preferences.name}</h2>
              <p>Curious traveler</p>
              <span className="demo-account-tag">
                <ShieldCheck size={15} /> {vault.user?'BazID account records':'Device profile'}
              </span>
              <div className="profile-stats">
                <div>
                  <strong>{favorites.length}</strong>
                  <span>Saved</span>
                </div>
                <div>
                  <strong>{currentCounts.trips}</strong>
                  <span>Trips</span>
                </div>
              </div>
            </div>
            <form className="profile-card profile-form" onSubmit={saveProfile}>
              <h2>Personal details</h2>
              <p>
                {vault.user?'These planning details synchronize with your verified BazID account. Changing the contact email does not change your BazID sign-in or verify that address.':'These details are saved on this device. Connect your existing BazID account below to synchronize plans.'}
              </p>
              <label>
                Display name
                <input
                  value={profileDraft.name}
                  onChange={e => {
                    setProfileDraft({ ...profileDraft, name: e.target.value });
                    setProfileNotice('');
                  }}
                  placeholder="Your name"
                />
              </label>
              <label>
                Email address
                <input
                  type="email"
                  value={profileDraft.email}
                  onChange={e => {
                    setProfileDraft({ ...profileDraft, email: e.target.value });
                    setProfileNotice('');
                  }}
                  placeholder="you@example.com"
                />
              </label>
              <div className="profile-divider" />
              <h3>Preferences</h3>
              <label className="notification-row">
                <span>
                  <Bell size={20} />
                  <span>
                    <strong>Planning reminders</strong>
                    <small>
                      {vault.user?'Control scheduled reminder delivery for this account. Save changes to synchronize this preference.':'Sign in with BazID to schedule reminders. No alerts are sent from the device profile.'}
                    </small>
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={profileDraft.notifications}
                  onChange={e => {
                    setProfileDraft({
                      ...profileDraft,
                      notifications: e.target.checked,
                    });
                    setProfileNotice('');
                  }}
                />
              </label>
              {profileNotice && (
                <p
                  className={
                    'profile-notice' +
                    (profileNotice.startsWith('Preferences') ? ' okay' : '')
                  }
                  role="status"
                >
                  {profileNotice}
                </p>
              )}
              <button className="primary-btn profile-save" type="submit">
                Save changes <Check size={17} />
              </button>
            </form>
          </div>
          <BookingAccount key={vault.scope} vault={vault} bazidURL={connectedURL('bazid')}/>
          <section className="data-card" aria-labelledby="data-heading"><h2 id="data-heading">Your Booking data</h2><p>Keep a copy of your saved ideas, demo reservations, profile and reservation notes, or merge a previous export. {vault.user?'Exports and imports apply to this account. Its synchronization status is shown above.':'Device records remain on this browser until you review and merge them into a verified BazID account.'}</p>
            <div className="note-actions"><button type="button" className="secondary-btn" onClick={()=>download(exportData({favorites,reservations,preferences,notes}),'bazaara-booking.json')}>Export Booking data</button><button type="button" className="secondary-btn" onClick={()=>importRef.current?.click()}>Import JSON</button>{connectedURL('workspace')&&<a href={new URL('internet/booking/notes',connectedURL('workspace')).href}>Open earlier Workspace notes <ArrowUpRight size={14}/></a>}</div>
            <input ref={importRef} className="visually-hidden" type="file" accept=".json,application/json" aria-label="Import Booking JSON file" onChange={async e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;setDataNotice('');try{if(file.size>2_000_000)throw Error('Choose a JSON file smaller than 2 MB.');const parsed=parseImport(await file.text());setImportPreview(parsed);}catch(error){setDataNotice(error instanceof Error?error.message:'The file could not be read.');}}}/>
            {importPreview&&<div className="import-review" role="region" aria-label="Review import"><h3>Review before importing</h3><p>{importPreview.favorites.length} saved ideas · {importPreview.reservations.length} demo reservations · {importPreview.notes.length} reservation notes. Existing entries with the same ID will be kept. Your profile stays as it is.</p><button type="button" className="secondary-btn" onClick={()=>setImportPreview(null)}>Close review</button><button type="button" className="primary-btn" onClick={()=>{try{if(vault.mergeImported(importPreview)){setImportPreview(null);setDataNotice('Import merged. Check storage and account synchronization status to confirm it is saved.');}}catch(error){setDataNotice(error instanceof Error?error.message:'The import could not be completed.');}}}>Merge records</button></div>}
            {dataNotice&&<p role="status">{dataNotice}</p>}
          </section>
        </section>
      )}

      </main>
      <section className="newsletter-block">
        <div className="container newsletter-inner">
          <div>
            <span className="section-eyebrow">SEE THE WORLD DIFFERENTLY</span>
            <h2>There's a whole world waiting.</h2>
            <p>
              Collect ideas, plan something special, and make room for more
              memories.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              categorySwitch('stays');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          >
            Explore stays <ArrowRight size={18} />
          </button>
        </div>
      </section>
      <footer className="site-footer" id="footer-faq">
        <div className="container footer-top">
          <div className="footer-brand">
            <div className="footer-logo">
              bazaara<span>.</span> <small>booking</small>
            </div>
            <p>
              Discover more. Remember more. A thoughtful way to plan your next
              adventure.
            </p>
          </div>
          <div className="footer-links">
            <div>
              <strong>Discover</strong>
              <button type="button" onClick={() => categorySwitch('stays')}>
                Stays
              </button>
              <button type="button" onClick={() => categorySwitch('flights')}>
                Flights
              </button>
              <button
                type="button"
                onClick={() => categorySwitch('experiences')}
              >
                Experiences
              </button>
            </div>
            <div>
              <strong>Your space</strong>
              <button type="button" onClick={() => navTo('saved')}>
                Saved places
              </button>
              <button type="button" onClick={() => navTo('trips')}>
                My trips
              </button>
              <button type="button" onClick={() => navTo('profile')}>
                Your profile
              </button>
            </div>
            <div>
              <strong>Good to know</strong>
              <span>Reservations are simulated</span>
              <span>No money is collected</span>
              <span>Sample inventory · BazID account sync available</span>
            </div>
          </div>
        </div>
        <div className="container footer-bottom">
          <span>
            © {new Date().getFullYear()} Bazaara Booking · Travel planner
          </span>
          <span>Designed for the journey.</span>
        </div>
      </footer>
      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        <button
          className={page === 'explore' ? 'active' : ''}
          onClick={() => navTo('explore')}
        >
          <Compass size={22} />
          <span>Explore</span>
        </button>
        <button
          className={page === 'saved' ? 'active' : ''}
          onClick={() => navTo('saved')}
        >
          <Heart size={22} />
          <span>Saved</span>
        </button>
        <button
          className={page === 'trips' ? 'active' : ''}
          onClick={() => navTo('trips')}
        >
          <Luggage size={22} />
          <span>Trips</span>
        </button>
        <button
          className={page === 'profile' ? 'active' : ''}
          onClick={() => navTo('profile')}
        >
          <UserRound size={22} />
          <span>Account</span>
        </button>
      </nav>

      {modal && (
        <dialog ref={dialogRef} className="booking-dialog" aria-label={modal==='checkout'?'Create demo reservation':modal==='cancel'?'Cancel reservation':modal==='confirmed'?'Reservation confirmed':'Listing details'} onCancel={()=>setModal(null)} onClick={e=>{if(e.target===e.currentTarget)setModal(null);}}>
          <div
            aria-label={
              modal === 'checkout'
                ? 'Create demo reservation'
                : modal === 'cancel'
                  ? 'Cancel reservation'
                  : modal === 'confirmed'
                    ? 'Reservation confirmed'
                    : 'Listing details'
            }
            className={
              'booking-modal ' +
              (modal === 'details'
                ? 'details-modal'
                : modal === 'checkout'
                  ? 'checkout-modal'
                  : 'small-modal')
            }
          >
            <button
              type="button"
              className="modal-close"
              aria-label="Close dialog"
              onClick={() => setModal(null)}
            >
              <X size={21} />
            </button>
            {modal === 'details' && selected && (
              <>
                <div className="detail-hero">
                  <img src={selected.photo} alt={selected.name} />
                  <span>CURATED TRAVEL IDEA</span>
                </div>
                <div className="detail-content">
                  <div className="detail-toprow">
                    <span className="section-eyebrow">{selected.type}</span>
                    <span className="detail-rating">
                      <Star size={15} fill="currentColor" />{' '}
                      {selected.rating.toFixed(2)} ({selected.reviews} reviews*)
                    </span>
                  </div>
                  <h2>{selected.name}</h2>
                  <p className="detail-place">
                    <MapPin size={16} /> {selected.subtitle} ·{' '}
                    {selected.country}
                  </p>
                  <p className="detail-desc">{selected.description}</p>
                  <h3>What makes it special</h3>
                  <div className="amenity-grid">
                    {selected.amenities.map(amenity => (
                      <span key={amenity}>
                        <CheckCircle2 size={17} /> {amenity}
                      </span>
                    ))}
                  </div>
                  <p className="detail-disclaimer">
                    *Ratings, reviews, amenities and photos are illustrative
                    placeholders for this demo, not verified listings.
                  </p>
                </div>
                <div className="detail-footer">
                  <div>
                    <strong>{money(selected.price)}</strong>
                    <small> / {selected.category==='stays'?'room / night':selected.category==='cars'?'day':selected.category==='flights'?'traveler':'person'}</small>
                    <span>Illustrative price + 8% demo fee</span>
                  </div>
                  <div className="detail-buttons">
                    <button
                      type="button"
                      className={
                        'detail-heart' +
                        (favorites.includes(selected.id) ? ' saved' : '')
                      }
                      onClick={() => toggleFavorite(selected.id)}
                      aria-label="Toggle saved"
                    >
                      <Heart
                        size={20}
                        fill={
                          favorites.includes(selected.id)
                            ? 'currentColor'
                            : 'none'
                        }
                      />
                    </button>
                    <button
                      type="button"
                      className="primary-btn"
                      onClick={() => openCheckout(selected)}
                    >
                      Reserve in demo <ArrowRight size={17} />
                    </button>
                  </div>
                </div>
              </>
            )}
            {modal === 'checkout' && selected && (
              <>
                <div className="modal-title-section">
                  <span className="section-eyebrow">ONE STEP CLOSER</span>
                  <h2>Review your reservation</h2>
                  <p>
                    Complete this preview form to save a simulated booking. No
                    payment is collected.
                  </p>
                </div>
                <div className="checkout-layout">
                  <form
                    id="booking-checkout-form"
                    onSubmit={reserve}
                    className="checkout-form"
                  >
                    <h3>Guest information</h3>
                    <label>
                      Full name
                      <input
                        maxLength={120}
                        value={bookingName}
                        onChange={e => {
                          setBookingName(e.target.value);
                          setBookingError('');
                        }}
                        placeholder="Your full name"
                        autoComplete="name"
                      />
                    </label>
                    <label>
                      Email address
                      <input
                        type="email"
                        maxLength={254}
                        value={bookingEmail}
                        onChange={e => {
                          setBookingEmail(e.target.value);
                          setBookingError('');
                        }}
                        placeholder="you@example.com"
                        autoComplete="email"
                      />
                    </label>
                    <h3>Booking dates</h3>
                    <div className="checkout-date-grid">
                      <label>
                        Start date
                        <input
                          type="date"
                          min={dateOffset(0)}
                          value={checkin}
                          onChange={e => setCheckin(e.target.value)}
                        />
                      </label>
                      {selected.category!=='experiences'&&<label>
                        End date
                        <input
                          type="date"
                          min={checkin}
                          value={checkout}
                          onChange={e => setCheckout(e.target.value)}
                        />
                      </label>}
                    </div>
                    <label>
                      Travelers
                      <select
                        aria-label="Travelers"
                        value={travelers}
                        onChange={e => setTravelers(Number(e.target.value))}
                      >
                        {Array.from({ length: 12 }, (_, i) => i + 1).map(n => (
                          <option key={n} value={n}>
                            {n} {n === 1 ? 'traveler' : 'travelers'}
                          </option>
                        ))}
                      </select>
                    </label>
                    {selected.category==='stays'&&<label>Rooms<select aria-label="Rooms" value={rooms} onChange={e=>setRooms(Number(e.target.value))}>{Array.from({length:6},(_,i)=>i+1).map(n=><option value={n} key={n}>{n} {n===1?'room':'rooms'}</option>)}</select></label>}
                    <label>Special requests (optional)<textarea maxLength={2000} value={specialRequests} onChange={e=>setSpecialRequests(e.target.value)} placeholder="Keep a note for your plans. This is not sent to a provider."/></label>
                    {!selectedQuote?.valid&&<p className="form-error" role="alert">Choose valid dates to see an estimate.</p>}
                    {bookingError && (
                      <p className="form-error" role="alert">
                        <CircleAlert size={16} /> {bookingError}
                      </p>
                    )}
                    <div className="checkout-assurance">
                      <ShieldCheck size={19} /> No charges. This is a simulated
                      reservation saved with your plans. No provider is contacted.
                    </div>
                    <button
                      type="submit"
                      className="primary-btn checkout-confirm"
                    >
                      Confirm demo reservation <ArrowRight size={17} />
                    </button>
                  </form>
                  <aside className="booking-summary">
                    <img src={selected.photo} alt="" />
                    <div className="booking-summary-body">
                      <span className="section-eyebrow">YOUR SELECTION</span>
                      <h3>{selected.name}</h3>
                      <p>
                        <MapPin size={14} /> {selected.city}, {selected.country}
                      </p>
                      <div className="summary-divider" />
                      <div className="summary-row"><span>{money(selected.price)} × {selected.category==='stays'?`${selectedQuote?.n||0} night${selectedQuote?.n===1?'':'s'} × ${rooms} room${rooms===1?'':'s'}`:selected.category==='cars'?`${selectedQuote?.n||0} days`:`${travelers} ${selected.category==='flights'?'travelers':'people'}`}</span><strong>{selectedQuote?.valid?money(selectedQuote.base):'—'}</strong></div>
                      <div className="summary-row">
                        <span>Demo service fee (8%)</span>
                        <strong>
                          {money(
                            selectedQuote?.fees||0
                          )}
                        </strong>
                      </div>
                      <div className="summary-divider" />
                      <div className="summary-row summary-total">
                        <span>Estimated total</span>
                        <strong>
                          {money(
                            selectedQuote?.total||0
                          )}
                        </strong>
                      </div>
                      <small>All prices are sample USD amounts.</small>
                    </div>
                  </aside>
                </div>
              </>
            )}
            {modal === 'confirmed' && (
              <div className="confirmation-body">
                <div className="confirmation-icon">
                  <Check size={33} />
                </div>
                <span className="section-eyebrow">IT'S IN YOUR PLANS</span>
                <h2>You're all set!</h2>
                <p>
                  Your demo reservation is saved. No real booking has been
                  placed and no payment has been taken.
                </p>
                <div className="confirmation-reference">
                  <span>Your reference</span>
                  <strong>{lastConfirmation}</strong>
                </div>
                <button
                  type="button"
                  className="primary-btn"
                  onClick={() => {
                    setModal(null);
                    navTo('trips');
                  }}
                >
                  View my trips <ArrowRight size={17} />
                </button>
                <button
                  type="button"
                  className="subtle-link"
                  onClick={() => setModal(null)}
                >
                  Keep exploring
                </button>
              </div>
            )}
            {modal === 'cancel' && (
              <div className="confirmation-body cancel-body">
                <div className="cancel-icon">
                  <CircleAlert size={28} />
                </div>
                <h2>Cancel this demo booking?</h2>
                <p>
                  This will mark the reservation as cancelled on this device. It
                  does not affect any real reservation.
                </p>
                <div className="cancel-buttons">
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => {
                      setModal(null);
                      setCancelId(null);
                    }}
                  >
                    Keep reservation
                  </button>
                  <button
                    type="button"
                    className="danger-btn"
                    onClick={confirmCancel}
                  >
                    Yes, cancel booking
                  </button>
                </div>
              </div>
            )}
          </div>
        </dialog>
      )}
    </div>
  );
}
