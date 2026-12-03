"use client";
import PriceChart from "./PriceChart";
import { useEffect, useRef, useState } from "react";
import {
  Plane,
  Hotel,
  MapPin,
  CalendarDays,
  Users,
  Search,
  ArrowRight,
  ArrowUpRight,
  ShieldCheck,
  SlidersHorizontal,
  Heart,
  Bell,
  Compass,
  Sparkles,
  Ticket,
  Wallet,
  RefreshCcw,
  Plus,
  X,
  Check,
  Globe2,
  Download,
  LifeBuoy,
} from "lucide-react";
import {
  CATEGORIES,
  CURRENCIES,
  STAY_AMENITIES,
  STAY_TYPES,
  priceText,
  filterOffers,
  novaTravel,
  convertMinor,
} from "./model.mjs";
import { APPS, appHref } from "../../smart-ui/src/registry";
import "./travel.css";
/* BAZAARA_PLATFORM_SYNC_LOADERS_V1 */
import {useSyncGuard, useSyncReload} from "../../platform-sync/src/react";
/* BAZAARA_PLATFORM_SYNC_EFFECTS_V1 */
import {useSyncEffect} from "../../platform-sync/src/react";



type Props = {
  mode: "flights" | "hotels" | "travel" | "booking";
  apiBase?: string;
};
const today = (offset = 0) =>
  new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
function download(value: unknown, name: string) {
  const u = URL.createObjectURL(
      new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }),
    ),
    a = document.createElement("a");
  a.href = u;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 1000);
}
function href(key: string) {
  const alias: Record<string, string> = { maps: "bmap" };
  key = alias[key] || key;
  let configured: Record<string, string> = {};
  try {
    configured = JSON.parse(process.env.NEXT_PUBLIC_BAZAARA_APP_URLS || "{}");
  } catch {}
  if (!configured.bmap && configured.maps) configured.bmap = configured.maps;
  const app = APPS.find((a) => a.slug === key),
    location =
      typeof window === "undefined"
        ? { hostname: "localhost", protocol: "http:" }
        : window.location;
  return app
    ? appHref(app, configured, location) || "http://localhost:3021/"
    : "http://localhost:3021/";
}
function StayDetails({
  stay,
  detailed = false,
}: {
  stay: any;
  detailed?: boolean;
}) {
  return (
    <div className="trv-stay-details">
      {stay.roomName && (
        <p>
          <strong>{stay.roomName}</strong>
          {stay.beds ? " · " + stay.beds : ""}
        </p>
      )}
      <div className="trv-offer-tags">
        {stay.starRating != null && (
          <span>{stay.starRating}-star property · supplier class</span>
        )}
        {stay.breakfastIncluded === true && <span>Breakfast included</span>}
        {stay.breakfastIncluded === false && (
          <span>Breakfast not included</span>
        )}
        {stay.maxOccupancy && (
          <span>Up to {stay.maxOccupancy} guests per room</span>
        )}
        {stay.review && (
          <span className="trv-guest-score">
            <b>{stay.review.score}/10</b> · {stay.review.count.toLocaleString()}{" "}
            guest ratings
          </span>
        )}
      </div>
      <details open={detailed || undefined}>
        <summary>Room, amenities & accessibility</summary>
        {stay.amenities?.length > 0 ? (
          <p>
            {stay.amenities
              .map((key: keyof typeof STAY_AMENITIES) => STAY_AMENITIES[key])
              .join(" · ")}
          </p>
        ) : (
          <p>Amenities have not been provided by this supplier.</p>
        )}
        {stay.accessibilityDetails && <p>{stay.accessibilityDetails}</p>}
        <p className="trv-subtle">
          Accessibility features are supplier-listed. Confirm that the selected
          room meets your requirements before booking.
        </p>
        {(stay.checkIn || stay.checkOut) && (
          <p>
            Check-in: {stay.checkIn || "Confirm with property"} · Check-out:{" "}
            {stay.checkOut || "Confirm with property"} · property local time
          </p>
        )}
        {stay.cancellationDeadline && (
          <p>
            Supplier cancellation deadline:{" "}
            {new Date(stay.cancellationDeadline).toLocaleString()}. The reviewed
            cancellation policy and fees apply.
          </p>
        )}
        {stay.review && (
          <p>
            Guest rating source: {stay.review.source}
            {stay.review.checkedAt
              ? " · supplied " +
                new Date(stay.review.checkedAt).toLocaleDateString()
              : ""}
            {stay.review.sourceURL && (
              <>
                {" "}
                ·{" "}
                <a
                  href={stay.review.sourceURL}
                  target="_blank"
                  rel="noreferrer"
                >
                  View rating source ↗
                </a>
              </>
            )}
          </p>
        )}
      </details>
    </div>
  );
}
export default function TravelApp({ mode, apiBase = "/api/travel/" }: Props) {
const __bzEffectGuard0=useSyncGuard();

const __bzSyncGuard0=useSyncGuard();
useSyncReload(()=>refresh(),["account"],{...({}),onAccessLost:()=>{__bzEffectGuard0();__bzSyncGuard0();setUser(null);setCap({});setNotice("");setOffers([]);setCalendar([]);setFavorites([]);setSavedOffers([]);setQuote(null);setBookings([]);setCancel(null);setWatches([]);setEvents([]);setGroups([]);setInvite("");setCases([]);setAnswer(null);setOperations(null);setFx(null);setSeats(null);}});

  const [tab, setTab] = useState(mode === "travel" ? "itinerary" : "search"),
    [user, setUser] = useState<{ id: string; name: string } | null>(null),
    [cap, setCap] = useState<any>({}),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [category, setCategory] = useState(mode === "hotels" ? "stays" : "flights"),
    [tripType, setTripType] = useState("return"),
    [slices, setSlices] = useState([
      { origin: "LOS", destination: "LHR", date: today(14) },
    ]),
    [returnDate, setReturnDate] = useState(today(21)),
    [adults, setAdults] = useState(1),
    [childAges, setChildAges] = useState(""),
    [cabin, setCabin] = useState("economy"),
    [currency, setCurrency] = useState("NGN"),
    [destination, setDestination] = useState(""),
    [start, setStart] = useState(today(14)),
    [end, setEnd] = useState(today(17)),
    [guests, setGuests] = useState(1),
    [rooms, setRooms] = useState(1),
    [offers, setOffers] = useState<any[]>([]),
    [filters, setFilters] = useState({
      sort: "best",
      stops: 9,
      airline: "",
      maxMinutes: 100000,
      checked: false,
      refundable: false,
      departureStart: "00:00",
      departureEnd: "23:59",
      breakfast: false,
      accessible: false,
      minReviewScore: 0,
      minStars: 0,
      propertyType: "",
      amenity: "",
    }),
    [calendar, setCalendar] = useState<any[]>([]),
    [favorites, setFavorites] = useState<string[]>([]),
    [savedOffers, setSavedOffers] = useState<any[]>([]),
    [quote, setQuote] = useState<any>(null),
    [travelers, setTravelers] = useState<any[]>([]),
    [contact, setContact] = useState({ email: "", phone: "" }),
    [accepted, setAccepted] = useState(false),
    [notify, setNotify] = useState(false),
    [bookings, setBookings] = useState<any[]>([]),
    [bookingFilter, setBookingFilter] = useState("all"),
    [bookingSearch, setBookingSearch] = useState(""),
    [cancel, setCancel] = useState<any>(null),
    [change, setChange] = useState<any>(null),
    [watches, setWatches] = useState<any[]>([]),
    [events, setEvents] = useState<any[]>([]),
    [groups, setGroups] = useState<any[]>([]),
    [groupTitle, setGroupTitle] = useState(""),
    [invite, setInvite] = useState(""),
    [joinToken, setJoinToken] = useState(""),
    [activeGroup, setActiveGroup] = useState(""),
    [plan, setPlan] = useState({ title: "", date: today(14), notes: "",address:"" }),
    [cases, setCases] = useState<any[]>([]),
    [supportText, setSupportText] = useState(""),
    [question, setQuestion] = useState(""),
    [answer, setAnswer] = useState<any>(null),
    [operations, setOperations] = useState<any>(null),
    [operationKind, setOperationKind] = useState("flight-status"),
    [operationQuery, setOperationQuery] = useState(""),
    [fx, setFx] = useState<any>(null),
    [seats, setSeats] = useState<any>(null),
    [seatPassenger, setSeatPassenger] = useState(0),
    [selectedServices, setSelectedServices] = useState<
      Record<string, { id: string; quantity: number }[]>
    >({}),
    [review, setReview] = useState({
      id: "",
      rating: 5,
      text: "",
      photoURL: "",
    });
  const title =
      mode === "flights"
        ? "Flights"
        : mode === "hotels"
          ? "Hotels"
          : mode === "travel"
            ? "Travel"
            : "Booking",
    privateRequest = useRef(false);
  async function request(
    operation: string,
    method = "GET",
    body?: unknown,
    owner = user?.id,
  ) {
    const response = await fetch(apiBase + operation, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(90000),
      headers: {
        accept: "application/json",
        ...(owner ? { "x-booking-account": owner } : {}),
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const value = await response.json();
    if (!response.ok) {
      if (response.status === 401) {
        setUser(null);
        setBookings([]);
        setGroups([]);
        setWatches([]);
        setQuote(null);
        setTravelers([]);
        setContact({ email: "", phone: "" });
        privateRequest.current = false;
      }
      throw Error(
        value.error || "The connected travel service is unavailable.",
      );
    }
    return value;
  }
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setNotice("");
    try {
      await action();
    } catch (e) {
      setNotice(
        e instanceof Error ? e.message : "The action could not complete.",
      );
    } finally {
      setBusy(false);
    }
  }
  function query() {
    return category === "flights"
      ? {
          category,
          currency,
          slices:
            tripType === "return"
              ? [
                  slices[0],
                  {
                    origin: slices[0].destination,
                    destination: slices[0].origin,
                    date: returnDate,
                  },
                ]
              : tripType === "oneway"
                ? [slices[0]]
                : slices,
          adults,
          childAges: childAges.trim()
            ? childAges.split(",").map((v) => Number(v.trim()))
            : [],
          cabin,
        }
      : { category, currency, destination, start, end, guests, rooms };
  }
  async function session() {
    const value = await request("session", "GET", undefined, undefined);
    if (value.user?.id !== user?.id) {
      setBookings([]);
      setGroups([]);
      setWatches([]);
      setEvents([]);
      setCases([]);
      setQuote(null);
      setTravelers([]);
      setContact({ email: "", phone: "" });
      privateRequest.current = false;
    }
    setUser(value.user);
    if (!value.user)
      setNotice(
        "Sign in through Bazaara Workspace, then reconnect to use supplier-backed reservations.",
      );
    return value.user;
  }
  useSyncEffect(() => {
const __bzEffectCurrent0=__bzEffectGuard0();

    void request("capabilities")
      .then(setCap)
      .catch(() =>
        ((value:Parameters<typeof setNotice>[0])=>__bzEffectCurrent0()?setNotice(value):undefined)("The Booking service is unavailable. Your existing device records remain available."),
      );
    try {
      const raw = JSON.parse(
        localStorage.getItem("bazaara.travel.favorites.v1") || "[]",
      );
      if (Array.isArray(raw) && raw.length <= 200) {
        const records = raw.filter(
          (v) =>
            v &&
            typeof v === "object" &&
            typeof v.id === "string" &&
            typeof v.title === "string" &&
            Number.isSafeInteger(v.totalMinor) &&
            typeof v.currency === "string",
        );
        ((value:Parameters<typeof setSavedOffers>[0])=>__bzEffectCurrent0()?setSavedOffers(value):undefined)(records);
        ((value:Parameters<typeof setFavorites>[0])=>__bzEffectCurrent0()?setFavorites(value):undefined)(records.map((v) => v.id));
      }
    } catch {
      ((value:Parameters<typeof setNotice>[0])=>__bzEffectCurrent0()?setNotice(value):undefined)("Saved favorites could not be read. Their stored copy was retained.");
    }
  }, [],["account","platform"],{...({}),onAccessLost:()=>{__bzEffectGuard0();__bzSyncGuard0();setUser(null);setCap({});setNotice("");setOffers([]);setCalendar([]);setFavorites([]);setSavedOffers([]);setQuote(null);setBookings([]);setCancel(null);setWatches([]);setEvents([]);setGroups([]);setInvite("");setCases([]);setAnswer(null);setOperations(null);setFx(null);setSeats(null);}});
  useEffect(() => {
    if (!user || privateRequest.current) return;
    privateRequest.current = true;
    const q = new URL(location.href).searchParams;
    void run(async () => {
      await refresh(user.id);
      if (q.get("offer"))
        await loadQuote(
          q.get("offer")!,
          user.id,
          q.get("services") ? JSON.parse(q.get("services")!) : [],
        );
      if (q.get("reservation")) {
        await request(
          "reconcile",
          "POST",
          { id: q.get("reservation") },
          user.id,
        );
        await refresh(user.id);
        setTab("bookings");
      }
    });
  }, [user]);
  async function refresh(owner = user?.id) {
const __bzSyncCurrent0=__bzSyncGuard0();

    if (!owner) throw Error("Connect your BazID account first.");
    const values = await Promise.all([
      request("bookings", "GET", undefined, owner),
      request("watches", "GET", undefined, owner),
      request("events", "GET", undefined, owner),
      request("groups", "GET", undefined, owner),
      request("support", "GET", undefined, owner),
    ]);
    ((value:Parameters<typeof setBookings>[0])=>__bzSyncCurrent0()?setBookings(value):undefined)(values[0].bookings);
    ((value:Parameters<typeof setWatches>[0])=>__bzSyncCurrent0()?setWatches(value):undefined)(values[1].watches);
    ((value:Parameters<typeof setEvents>[0])=>__bzSyncCurrent0()?setEvents(value):undefined)(values[2].events);
    ((value:Parameters<typeof setGroups>[0])=>__bzSyncCurrent0()?setGroups(value):undefined)(values[3].groups);
    ((value:Parameters<typeof setCases>[0])=>__bzSyncCurrent0()?setCases(value):undefined)(values[4].cases);
  }
  function saveFavorite(id: string) {
    const current =
      offers.find((o) => o.id === id) || savedOffers.find((o) => o.id === id);
    if (!current) return;
    const next = favorites.includes(id)
      ? savedOffers.filter((v) => v.id !== id)
      : [current, ...savedOffers.filter((v) => v.id !== id)].slice(0, 200);
    setSavedOffers(next);
    setFavorites(next.map((o) => o.id));
    try {
      localStorage.setItem("bazaara.travel.favorites.v1", JSON.stringify(next));
    } catch {
      setNotice("Favorites remain in this session.");
    }
  }
  async function loadQuote(
    id: string,
    owner = user?.id,
    services = selectedServices[id] || [],
  ) {
    const q = await request("quote", "POST", { offerId: id, services }, owner);
    setQuote(q);
    setTravelers(
      Array.from({ length: q.travelerCount }, () => ({
        givenName: "",
        familyName: "",
        bornOn: "",
        gender: "",
        title: "mr",
      })),
    );
    setAccepted(false);
    setSeats(null);
    setTab("checkout");
  }
  function toBooking(id: string) {
    const u = new URL("/connected", href("booking"));
    u.searchParams.set("offer", id);
    if (selectedServices[id]?.length)
      u.searchParams.set("services", JSON.stringify(selectedServices[id]));
    return u.href;
  }
  const filtered = filterOffers(
      tab === "saved" ? savedOffers : offers,
      filters,
    ) as any[],
    trip = groups.find((g) => g.id === activeGroup),
    confirmed = bookings.filter((b) => b.state === "confirmed"),
    allAirlines = [
      ...new Set(offers.flatMap((o) => o.airlines || [])),
    ] as string[];
  function links(o: any) {
    const first = o.slices?.[0]?.segments?.[0],
      last = o.slices?.at(-1)?.segments?.at(-1),
      place = o.location || last?.toName || o.title,
      date = (o.start || last?.arrival || start).slice(0, 10),
      weather = new URL(href("weather")),
      maps = new URL(href("maps"));
    if (Number.isFinite(o.lat) && Number.isFinite(o.lon)) {
      weather.searchParams.set("lat", o.lat);
      weather.searchParams.set("lon", o.lon);
      weather.searchParams.set("name", place);
      maps.searchParams.set("q", o.lat + ", " + o.lon);
    } else {
      weather.searchParams.set("q", place);
      maps.searchParams.set("q", place);
    }
    weather.searchParams.set("date", date);
    return { weather: weather.href, maps: maps.href };
  }
  return (
    <div className={"trv-shell trv-" + mode}>
      <a className="trv-skip" href="#travel-content">
        Skip to content
      </a>
      <header className="trv-header">
        <a className="trv-brand" href={href("workspace")}>
          <span>B</span>
          <b>
            Bazaara<small>{title}</small>
          </b>
        </a>
        <nav aria-label="Connected travel apps">
          {[
            ["flights", "Flights"],
            ["hotels", "Hotels"],
            ["booking", "Booking"],
            ["travel", "Travel"],
          ].map(([id, name]) => (
            <a
              key={id}
              aria-current={mode === id ? "page" : undefined}
              href={
                id === "booking"
                  ? new URL("/connected", href(id)).href
                  : href(id)
              }
            >
              {name}
            </a>
          ))}
        </nav>
        <button disabled={busy} onClick={() => void run(session)}>
          <Users size={16} />
          {user ? user.name : "Connect BazID"}
        </button>
        <a className="trv-all" href={href("workspace")}>
          All apps ↗
        </a>
      </header>
      <main id="travel-content">
        <section className="trv-intro">
          <div>
            <span className="trv-kicker">BAZAARA · CONNECTED TRAVEL</span>
            <h1>
              {mode === "flights" ? (
                <>
                  A better way
                  <br />
                  to get <em>there.</em>
                </>
              ) : mode === "hotels" ? (
                <>
                  Find a place
                  <br />
                  to feel <em>at home.</em>
                </>
              ) : mode === "travel" ? (
                <>
                  Every little plan.
                  <br />
                  <em>One lovely trip.</em>
                </>
              ) : (
                <>
                  Your reservations.
                  <br />
                  <em>All together.</em>
                </>
              )}
            </h1>
            <p>
              {mode === "flights"
                ? "Compare participating airlines, explore dates and review every detail before Booking."
                : mode === "hotels"
                  ? "Discover rooms, compare total prices and keep each stay connected to your journey."
                  : mode === "travel"
                    ? "Flights, stays, transport and things to do, arranged around your days."
                    : "Flights, stays, cars, experiences, appointments, restaurants and events. One reservation dashboard."}
            </p>
          </div>
          <div className="trv-orbit" aria-hidden="true">
            <span>↗</span>
            <i />
            <small>
              {mode === "flights"
                ? "THE WORLD IS CALLING"
                : mode === "hotels"
                  ? "MAKE YOURSELF AT HOME"
                  : "GOOD PLANS GO PLACES"}
            </small>
          </div>
        </section>
        <div
          className="trv-tabs"
          role="navigation"
          aria-label={title + " sections"}
        >
          {[
            ["search", "Discover", Compass],
            ["saved", "Saved", Heart],
            ["bookings", "My bookings", Ticket],
            ["itinerary", "My itinerary", CalendarDays],
            ["tracking", "Price tracking", Bell],
            ["nova", "Nova", Sparkles],
            ["support", "Support", LifeBuoy],
          ].map(([id, label, Icon]) => {
            const I = Icon as typeof Plane;
            return (
              <button
                key={String(id)}
                aria-pressed={tab === id}
                onClick={() => setTab(String(id))}
              >
                <I size={16} />
                {String(label)}
              </button>
            );
          })}
        </div>
        {notice && (
          <p className="trv-notice" role="status">
            {notice}
          </p>
        )}
        <div className="trv-service-status">
          <span>
            <i className={cap.flights || cap.stays ? "configured" : ""} />
            {cap.sources?.length
              ? cap.sources.join(" + ")
              : "Connect your inventory provider"}
          </span>
          <span>Settlement uses the supplier’s quoted currency</span>
          <button
            disabled={busy}
            onClick={() =>
              void run(async () => {
                setCap(await request("capabilities"));
                if (user) await refresh();
              })
            }
          >
            <RefreshCcw size={13} />
            Refresh
          </button>
        </div>
        {["search", "saved"].includes(tab) && (
          <>
            {tab === "saved" && (
              <p className="trv-subtle">
                Saved offers retain the displayed details on this device.
                Expired offers need a new supplier search; a saved price does
                not hold inventory.
              </p>
            )}
            <form
              className="trv-search"
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  if (!user)
                    throw Error(
                      "Connect BazID before searching supplier inventory.",
                    );
                  const value = await request("search", "POST", query());
                  setOffers(value.offers);
                  setCalendar([]);
                  setNotice(
                    value.partial
                      ? "Some providers did not respond. Available supplier results are shown."
                      : value.offers.length
                        ? "Supplier offers loaded. Availability and totals are rechecked before checkout."
                        : "No offers were returned. Try different dates or airports.",
                  );
                });
              }}
            >
              {mode !== "flights" && mode !== "hotels" && (
                <label>
                  Reservation type
                  <select
                    aria-label="Reservation type"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
              )}
              {category === "flights" ? (
                <>
                  <div className="trv-search-options">
                    <label>
                      Journey
                      <select
                        aria-label="Flight journey type"
                        value={tripType}
                        onChange={(e) => setTripType(e.target.value)}
                      >
                        <option value="return">Return</option>
                        <option value="oneway">One way</option>
                        <option value="multi">Multi-city / open jaw</option>
                      </select>
                    </label>
                    <label>
                      Adults
                      <input
                        type="number"
                        min={1}
                        max={9}
                        value={adults}
                        onChange={(e) => setAdults(Number(e.target.value))}
                      />
                    </label>
                    <label>
                      Child ages
                      <input
                        value={childAges}
                        placeholder="e.g. 6, 12"
                        maxLength={30}
                        onChange={(e) => setChildAges(e.target.value)}
                      />
                    </label>
                    <label>
                      Cabin
                      <select
                        aria-label="Cabin class"
                        value={cabin}
                        onChange={(e) => setCabin(e.target.value)}
                      >
                        {[
                          "economy",
                          "premium_economy",
                          "business",
                          "first",
                        ].map((v) => (
                          <option key={v}>{v}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Display currency
                      <select
                        aria-label="Display currency"
                        value={currency}
                        onChange={(e) => setCurrency(e.target.value)}
                      >
                        {CURRENCIES.map((c) => (
                          <option key={c}>{c}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  {(tripType === "multi" ? slices : [slices[0]]).map((s, i) => (
                    <div className="trv-flight-leg" key={i}>
                      <label>
                        From · IATA code
                        <input
                          aria-label={"Flight " + (i + 1) + " origin"}
                          maxLength={3}
                          value={s.origin}
                          onChange={(e) =>
                            setSlices((v) =>
                              v.map((x, k) =>
                                k === i
                                  ? {
                                      ...x,
                                      origin: e.target.value.toUpperCase(),
                                    }
                                  : x,
                              ),
                            )
                          }
                        />
                      </label>
                      <span aria-hidden="true">↗</span>
                      <label>
                        To · IATA code
                        <input
                          aria-label={"Flight " + (i + 1) + " destination"}
                          maxLength={3}
                          value={s.destination}
                          onChange={(e) =>
                            setSlices((v) =>
                              v.map((x, k) =>
                                k === i
                                  ? {
                                      ...x,
                                      destination: e.target.value.toUpperCase(),
                                    }
                                  : x,
                              ),
                            )
                          }
                        />
                      </label>
                      <label>
                        Departure
                        <input
                          aria-label={"Flight " + (i + 1) + " date"}
                          type="date"
                          min={today()}
                          value={s.date}
                          onChange={(e) =>
                            setSlices((v) =>
                              v.map((x, k) =>
                                k === i ? { ...x, date: e.target.value } : x,
                              ),
                            )
                          }
                        />
                      </label>
                      {tripType === "multi" && i > 0 && (
                        <button
                          type="button"
                          aria-label={"Remove flight " + (i + 1)}
                          onClick={() =>
                            setSlices((v) => v.filter((_, k) => k !== i))
                          }
                        >
                          <X size={17} />
                        </button>
                      )}
                    </div>
                  ))}
                  {tripType === "return" && (
                    <label className="trv-return">
                      Return date
                      <input
                        type="date"
                        min={slices[0].date}
                        value={returnDate}
                        onChange={(e) => setReturnDate(e.target.value)}
                      />
                    </label>
                  )}
                  {tripType === "multi" && (
                    <button
                      type="button"
                      disabled={slices.length >= 6}
                      onClick={() =>
                        setSlices((v) => [
                          ...v,
                          {
                            origin: v.at(-1)!.destination,
                            destination: "",
                            date: v.at(-1)!.date,
                          },
                        ])
                      }
                    >
                      <Plus size={16} />
                      Add flight leg
                    </button>
                  )}
                </>
              ) : (
                <div className="trv-stay-fields">
                  <label>
                    Destination, place or service
                    <input
                      value={destination}
                      onChange={(e) => setDestination(e.target.value)}
                      placeholder="Where are you going?"
                      maxLength={200}
                    />
                  </label>
                  <label>
                    From
                    <input
                      type="date"
                      min={today()}
                      value={start}
                      onChange={(e) => setStart(e.target.value)}
                    />
                  </label>
                  <label>
                    Until
                    <input
                      type="date"
                      min={start}
                      value={end}
                      onChange={(e) => setEnd(e.target.value)}
                    />
                  </label>
                  <label>
                    Guests
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={guests}
                      onChange={(e) => setGuests(Number(e.target.value))}
                    />
                  </label>
                  {category === "stays" && (
                    <label>
                      Rooms
                      <input
                        type="number"
                        min={1}
                        max={8}
                        value={rooms}
                        onChange={(e) => setRooms(Number(e.target.value))}
                      />
                    </label>
                  )}
                </div>
              )}
              <div className="trv-search-footer">
                <p>
                  <ShieldCheck size={15} />
                  No payment is collected by searching.
                </p>
                <button className="trv-primary" disabled={busy}>
                  <Search size={17} />
                  {busy ? "Searching…" : "Search available " + category}
                </button>
              </div>
            </form>
            <section className="trv-results">
              <div className="trv-results-heading">
                <div>
                  <span className="trv-kicker">YOUR OPTIONS</span>
                  <h2>
                    {offers.length
                      ? filtered.length +
                        (filtered.length === 1
                          ? " offer to explore"
                          : " offers to explore")
                      : "Let’s find your next little adventure."}
                  </h2>
                  <p>
                    Only connected supplier inventory appears here.
                    Participating providers may cover different airlines,
                    properties and destinations.
                  </p>
                </div>
                {offers.length > 0 && (
                  <button
                    onClick={() =>
                      void run(async () => {
                        const value = await request("watches", "POST", {
                          query: query(),
                        });
                        setWatches((v) => [...v, value]);
                        setNotice(
                          "Fare watch saved. Background checks require the Booking service running.",
                        );
                      })
                    }
                  >
                    <Bell size={16} />
                    Track this search
                  </button>
                )}
              </div>
              {category === "flights" && (
                <div className="trv-date-actions">
                  <button
                    disabled={busy || !user}
                    onClick={() =>
                      void run(async () =>
                        setCalendar(
                          (await request("flexible", "POST", query())).days,
                        ),
                      )
                    }
                  >
                    <CalendarDays size={16} />
                    Compare flexible dates · ±3 days
                  </button>
                  <button
                    disabled={busy || !user}
                    onClick={() =>
                      void run(async () =>
                        setOperations(
                          await request("operations", "POST", {
                            kind: "airport-guide",
                            query: slices[0].origin,
                            includeNearby: true,
                          }),
                        ),
                      )
                    }
                  >
                    <MapPin size={16} />
                    Alternative airports & guides
                  </button>
                </div>
              )}
              {calendar.length > 1 && (
                <PriceChart
                  label="Flexible date prices"
                  points={calendar.map((d) => ({
                    label: d.date.slice(5),
                    value: d.totalMinor,
                    currency: d.currency,
                  }))}
                />
              )}
              {calendar.length > 0 && (
                <section
                  className="trv-calendar"
                  aria-label="Flexible flight price calendar"
                >
                  {calendar.map((d) => (
                    <button
                      key={d.date}
                      disabled={!d.available}
                      onClick={() => {
                        const difference = Math.round(
                          (Date.parse(d.date) - Date.parse(slices[0].date)) /
                            86400000,
                        );
                        setSlices((v) =>
                          v.map((s) => ({
                            ...s,
                            date: new Date(
                              Date.parse(s.date) + difference * 86400000,
                            )
                              .toISOString()
                              .slice(0, 10),
                          })),
                        );
                        setReturnDate(
                          new Date(
                            Date.parse(returnDate) + difference * 86400000,
                          )
                            .toISOString()
                            .slice(0, 10),
                        );
                        setNotice(
                          "Dates updated. Search again to review offers for these dates.",
                        );
                      }}
                    >
                      <span>{d.date}</span>
                      <b>
                        {d.available
                          ? priceText(d.totalMinor, d.currency)
                          : "Unavailable"}
                      </b>
                    </button>
                  ))}
                </section>
              )}
              <div className="trv-filter-bar">
                <SlidersHorizontal size={16} />
                <label>
                  Sort
                  <select
                    aria-label="Sort offers"
                    value={filters.sort}
                    onChange={(e) =>
                      setFilters({ ...filters, sort: e.target.value })
                    }
                  >
                    <option value="best">Best balance</option>
                    <option value="cheapest">Cheapest</option>
                    {category === "flights" && (
                      <option value="quickest">Quickest</option>
                    )}
                  </select>
                </label>
                {category === "flights" && (
                  <>
                    <label>
                      Stops
                      <select
                        aria-label="Maximum stops"
                        value={filters.stops}
                        onChange={(e) =>
                          setFilters({
                            ...filters,
                            stops: Number(e.target.value),
                          })
                        }
                      >
                        <option value={9}>Any stops</option>
                        <option value={0}>Nonstop</option>
                        <option value={1}>Up to 1 stop</option>
                      </select>
                    </label>
                    <label>
                      Airline
                      <select
                        aria-label="Airline filter"
                        value={filters.airline}
                        onChange={(e) =>
                          setFilters({ ...filters, airline: e.target.value })
                        }
                      >
                        <option value="">All participating airlines</option>
                        {allAirlines.map((a) => (
                          <option key={a}>{a}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Maximum hours
                      <input
                        aria-label="Maximum flight hours"
                        type="number"
                        min={1}
                        max={1000}
                        value={
                          filters.maxMinutes === 100000
                            ? ""
                            : filters.maxMinutes / 60
                        }
                        placeholder="Any"
                        onChange={(e) =>
                          setFilters({
                            ...filters,
                            maxMinutes: e.target.value
                              ? Number(e.target.value) * 60
                              : 100000,
                          })
                        }
                      />
                    </label>
                    <label>
                      Departure after
                      <input
                        type="time"
                        value={filters.departureStart}
                        onChange={(e) =>
                          setFilters({
                            ...filters,
                            departureStart: e.target.value,
                          })
                        }
                      />
                    </label>
                    <label>
                      Before
                      <input
                        type="time"
                        value={filters.departureEnd}
                        onChange={(e) =>
                          setFilters({
                            ...filters,
                            departureEnd: e.target.value,
                          })
                        }
                      />
                    </label>
                    <label className="trv-check">
                      <input
                        type="checkbox"
                        checked={filters.checked}
                        onChange={(e) =>
                          setFilters({ ...filters, checked: e.target.checked })
                        }
                      />
                      Checked bag included
                    </label>
                  </>
                )}
                {category === "stays" && (
                  <>
                    <label>
                      Property type
                      <select
                        aria-label="Property type"
                        value={filters.propertyType}
                        onChange={(e) =>
                          setFilters({
                            ...filters,
                            propertyType: e.target.value,
                          })
                        }
                      >
                        <option value="">Any property</option>
                        {Object.entries(STAY_TYPES).map(([key, label]) => (
                          <option key={key} value={key}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Guest rating
                      <select
                        aria-label="Minimum guest rating"
                        value={filters.minReviewScore}
                        onChange={(e) =>
                          setFilters({
                            ...filters,
                            minReviewScore: Number(e.target.value),
                          })
                        }
                      >
                        <option value={0}>Any rating</option>
                        <option value={7}>7+ · Good</option>
                        <option value={8}>8+ · Very good</option>
                        <option value={9}>9+ · Excellent</option>
                      </select>
                    </label>
                    <label>
                      Property class
                      <select
                        aria-label="Minimum property stars"
                        value={filters.minStars}
                        onChange={(e) =>
                          setFilters({
                            ...filters,
                            minStars: Number(e.target.value),
                          })
                        }
                      >
                        <option value={0}>Any class</option>
                        {[3, 4, 5].map((v) => (
                          <option value={v} key={v}>
                            {v}+ stars
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Amenity
                      <select
                        aria-label="Accommodation amenity"
                        value={filters.amenity}
                        onChange={(e) =>
                          setFilters({ ...filters, amenity: e.target.value })
                        }
                      >
                        <option value="">Any amenity</option>
                        {Object.entries(STAY_AMENITIES).map(([key, label]) => (
                          <option key={key} value={key}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="trv-check">
                      <input
                        type="checkbox"
                        checked={filters.breakfast}
                        onChange={(e) =>
                          setFilters({
                            ...filters,
                            breakfast: e.target.checked,
                          })
                        }
                      />
                      Breakfast included
                    </label>
                    <label className="trv-check">
                      <input
                        type="checkbox"
                        checked={filters.accessible}
                        onChange={(e) =>
                          setFilters({
                            ...filters,
                            accessible: e.target.checked,
                          })
                        }
                      />
                      Accessible room listed
                    </label>
                  </>
                )}
                <label className="trv-check">
                  <input
                    type="checkbox"
                    checked={filters.refundable}
                    onChange={(e) =>
                      setFilters({ ...filters, refundable: e.target.checked })
                    }
                  />
                  Refundable
                </label>
              </div>
              <div className="trv-offers">
                {filtered.map((o) => (
                  <article className="trv-offer" key={o.id}>
                    <div className="trv-offer-symbol">
                      {category === "flights" ? (
                        <Plane size={26} />
                      ) : category === "stays" ? (
                        <Hotel size={26} />
                      ) : (
                        <Ticket size={26} />
                      )}
                    </div>
                    <div className="trv-offer-main">
                      <div className="trv-offer-top">
                        <span>
                          {o.providerName || o.provider} ·{" "}
                          {o.liveMode
                            ? "Supplier live mode"
                            : "Supplier test mode"}
                        </span>
                        <button
                          aria-label={
                            favorites.includes(o.id)
                              ? "Unsave " + o.title
                              : "Save " + o.title
                          }
                          aria-pressed={favorites.includes(o.id)}
                          onClick={() => saveFavorite(o.id)}
                        >
                          <Heart size={17} />
                        </button>
                      </div>
                      <h3>{o.title}</h3>
                      {o.slices?.map((s: any, i: number) => (
                        <div className="trv-route" key={i}>
                          {s.segments?.map((g: any, k: number) => (
                            <span key={k}>
                              <b>
                                {g.departure?.slice(11, 16)} {g.from}
                              </b>
                              <span> → </span>
                              <b>
                                {g.arrival?.slice(11, 16)} {g.to}
                              </b>
                              <small>
                                {g.airline} {g.number} ·{" "}
                                {g.departure?.slice(0, 10)} · local airport
                                times
                              </small>
                            </span>
                          ))}
                        </div>
                      ))}
                      {o.location && (
                        <p>
                          <MapPin size={14} />
                          {o.location}
                        </p>
                      )}
                      {o.category === "stays" && o.stay && (
                        <StayDetails stay={o.stay} />
                      )}
                      <div className="trv-offer-tags">
                        <span>
                          {o.refundable === null
                            ? "Refund rules require confirmation"
                            : o.refundable
                              ? "Refundable · see fees"
                              : "Non-refundable"}
                        </span>
                        {category === "flights" && (
                          <>
                            <span>
                              {o.stops === 0 ? "Nonstop" : o.stops + " stops"}
                            </span>
                            <span>
                              {o.checkedBags == null
                                ? "Check baggage allowance"
                                : o.checkedBags + " checked bags included"}
                            </span>
                            {o.emissionsKg != null && (
                              <span>
                                {o.emissionsKg} kg CO₂ · supplier estimate
                              </span>
                            )}
                            {o.selfTransfer && (
                              <strong>
                                Self-transfer · separate-ticket risks
                              </strong>
                            )}
                          </>
                        )}
                      </div>
                      <details>
                        <summary>Fare conditions, taxes & details</summary>
                        <p>
                          {o.policy ||
                            "Final change/cancellation terms are rechecked in the supplier quote."}
                        </p>
                        <p>
                          Base:{" "}
                          {o.baseMinor == null
                            ? "Not separated by supplier"
                            : priceText(o.baseMinor, o.currency)}{" "}
                          · Taxes:{" "}
                          {o.taxMinor == null
                            ? "See supplier total"
                            : priceText(o.taxMinor, o.currency)}
                        </p>
                        {o.conditions && (
                          <p>
                            The supplier’s current rules apply to each flight
                            and fare family. Get a cancellation or change quote
                            before making a decision.
                          </p>
                        )}
                        {category === "flights" && (
                          <button
                            disabled={busy}
                            onClick={() =>
                              void run(async () => {
                                setSeats({
                                  offerId: o.id,
                                  title: o.title,
                                  data: await request("seats", "POST", {
                                    offerId: o.id,
                                  }),
                                });
                                setSeatPassenger(0);
                              })
                            }
                          >
                            Seats & baggage calculator
                          </button>
                        )}
                        <a
                          href={links(o).maps}
                          target="_blank"
                          rel="noreferrer"
                        >
                          View location in BMap ↗
                        </a>
                      </details>
                    </div>
                    <div className="trv-offer-price">
                      <strong>{priceText(o.totalMinor, o.currency)}</strong>
                      <small>Total quoted price</small>
                      <small>
                        Expires {new Date(o.expiresAt).toLocaleTimeString()}
                      </small>
                      {mode === "booking" ? (
                        <button
                          className="trv-primary"
                          disabled={busy}
                          onClick={() => void run(() => loadQuote(o.id))}
                        >
                          Review quote <ArrowRight size={15} />
                        </button>
                      ) : (
                        <a className="trv-primary" href={toBooking(o.id)}>
                          Review in Booking <ArrowRight size={15} />
                        </a>
                      )}
                      <button
                        disabled={busy || o.currency === currency}
                        onClick={() =>
                          void run(async () => {
                            setFx(
                              await request("fx", "POST", {
                                base: o.currency,
                                target: currency,
                              }),
                            );
                          })
                        }
                      >
                        Convert display price
                      </button>
                      {fx?.base === o.currency && (
                        <small>
                          Approx.{" "}
                          {priceText(
                            convertMinor(
                              o.totalMinor,
                              o.currency,
                              fx.target,
                              fx.rate,
                            ),
                            fx.target,
                          )}{" "}
                          · rate {new Date(fx.at).toLocaleDateString()} ·
                          settlement {o.currency}
                        </small>
                      )}
                    </div>
                  </article>
                ))}
              </div>
              {offers.length > 0 && filtered.length === 0 && (
                <div className="trv-empty" role="status">
                  <h3>No offers match these filters.</h3>
                  <p>
                    Try a different rating, property type or included service.
                  </p>
                  <button
                    onClick={() =>
                      setFilters({
                        sort: "best",
                        stops: 9,
                        airline: "",
                        maxMinutes: 100000,
                        checked: false,
                        refundable: false,
                        departureStart: "00:00",
                        departureEnd: "23:59",
                        breakfast: false,
                        accessible: false,
                        minReviewScore: 0,
                        minStars: 0,
                        propertyType: "",
                        amenity: "",
                      })
                    }
                  >
                    Reset search filters
                  </button>
                </div>
              )}
              {!offers.length && (
                <div className="trv-empty">
                  <Compass size={34} />
                  <h3>Your next journey starts here.</h3>
                  <p>
                    Choose your dates and connect BazID to search configured
                    supplier inventory. Existing sample reservations remain in
                    Booking’s original app.
                  </p>
                  {mode === "booking" && (
                    <a href="/">Open existing Booking records ↗</a>
                  )}
                </div>
              )}
            </section>
          </>
        )}
        {tab === "checkout" && quote && (
          <section className="trv-card trv-checkout">
            <div className="trv-section-heading">
              <div>
                <span className="trv-kicker">REVIEW BEFORE PAYMENT</span>
                <h2>{quote.offer.title}</h2>
              </div>
              <strong>
                {priceText(quote.offer.totalMinor, quote.offer.currency)}
              </strong>
            </div>
            {quote.priceChanged && (
              <p className="trv-notice">
                The supplier changed this price. The total shown here is the new
                quote; review it before continuing.
              </p>
            )}
            {quote.offer.services?.length > 0 && (
              <p>
                Selected extras:{" "}
                {quote.offer.services
                  .map(
                    (s: any) =>
                      s.label +
                      " × " +
                      s.quantity +
                      " (" +
                      priceText(s.amountMinor * s.quantity, s.currency) +
                      ")",
                  )
                  .join(" · ")}
                . Included in the reviewed total.
              </p>
            )}
            <p>
              Quote expires {new Date(quote.expires).toLocaleString()} ·{" "}
              {quote.offer.liveMode
                ? "Live supplier inventory"
                : "Supplier test inventory"}
            </p>
            <div
              className="trv-payment-readiness"
              role="status"
              aria-live="polite"
            >
              <div>
                <strong>
                  {quote.checkout?.ready
                    ? "BPay checkout ready"
                    : "Checkout paused"}
                </strong>
                <p>
                  {quote.checkout?.message ||
                    "Check the payment connection before continuing."}
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const checkout = await request(
                      "payment-readiness",
                      "POST",
                      { quoteId: quote.id },
                    );
                    setQuote((value: any) =>
                      value?.id === quote.id ? { ...value, checkout } : value,
                    );
                  })
                }
              >
                <RefreshCcw size={15} />
                Recheck BPay
              </button>
            </div>
            <details>
              <summary>Supplier conditions</summary>
              <p>
                {quote.offer.policy || "Review the supplier conditions below."}
              </p>
              <p>
                Refunds before departure:{" "}
                {quote.offer.refundable === true
                  ? "Permitted under supplier conditions"
                  : quote.offer.refundable === false
                    ? "Not permitted"
                    : "Requires supplier review"}
                . Changes:{" "}
                {quote.offer.changeable === true
                  ? "Permitted under supplier conditions"
                  : quote.offer.changeable === false
                    ? "Not permitted"
                    : "Requires supplier review"}
                .
              </p>
            </details>
            {quote.offer.category === "stays" && quote.offer.stay && (
              <StayDetails stay={quote.offer.stay} detailed />
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  const result = await request("checkout", "POST", {
                    quoteId: quote.id,
                    key: "checkout-" + quote.id,
                    travelers,
                    contact,
                    confirm: accepted,
                    notifications: notify,
                  });
                  if (result.payment?.checkoutURL)
                    window.location.assign(result.payment.checkoutURL);
                  else {
                    setNotice(
                      "Checkout needs reconciliation. No second payment was initialized.",
                    );
                    await refresh();
                  }
                });
              }}
            >
              {travelers.map((p, i) => (
                <fieldset key={i}>
                  <legend>Traveler {i + 1}</legend>
                  <div className="trv-form-grid">
                    {[
                      ["givenName", "Legal given name"],
                      ["familyName", "Legal family name"],
                    ].map(([key, label]) => (
                      <label key={key}>
                        {label}
                        <input
                          required
                          maxLength={80}
                          value={p[key]}
                          onChange={(e) =>
                            setTravelers((v) =>
                              v.map((x, k) =>
                                i === k ? { ...x, [key]: e.target.value } : x,
                              ),
                            )
                          }
                        />
                      </label>
                    ))}
                    {quote.offer.category === "flights" && (
                      <>
                        <label>
                          Date of birth
                          <input
                            required
                            type="date"
                            max={today()}
                            value={p.bornOn}
                            onChange={(e) =>
                              setTravelers((v) =>
                                v.map((x, k) =>
                                  i === k
                                    ? { ...x, bornOn: e.target.value }
                                    : x,
                                ),
                              )
                            }
                          />
                        </label>
                        <label>
                          Title
                          <select
                            value={p.title}
                            onChange={(e) =>
                              setTravelers((v) =>
                                v.map((x, k) =>
                                  i === k ? { ...x, title: e.target.value } : x,
                                ),
                              )
                            }
                          >
                            {["mr", "mrs", "ms", "miss", "dr", "mx"].map(
                              (t) => (
                                <option key={t}>{t}</option>
                              ),
                            )}
                          </select>
                        </label>
                        <label>
                          Gender required by airline
                          <select
                            aria-label="Gender required by airline"
                            required
                            value={p.gender}
                            onChange={(e) =>
                              setTravelers((v) =>
                                v.map((x, k) =>
                                  i === k
                                    ? { ...x, gender: e.target.value }
                                    : x,
                                ),
                              )
                            }
                          >
                            <option value="">Choose</option>
                            <option value="m">M</option>
                            <option value="f">F</option>
                          </select>
                        </label>
                      </>
                    )}
                  </div>
                </fieldset>
              ))}
              <div className="trv-form-grid">
                <label>
                  Contact email
                  <input
                    type="email"
                    required
                    value={contact.email}
                    maxLength={320}
                    onChange={(e) =>
                      setContact({ ...contact, email: e.target.value })
                    }
                  />
                </label>
                <label>
                  International phone
                  <input
                    type="tel"
                    required
                    value={contact.phone}
                    placeholder="+234…"
                    maxLength={20}
                    onChange={(e) =>
                      setContact({ ...contact, phone: e.target.value })
                    }
                  />
                </label>
              </div>
              <p className="trv-subtle">
                Traveler details are encrypted on the Booking server before
                checkout. Card details are entered only on the connected BPay
                checkout.
              </p>
              <label className="trv-check">
                <input
                  type="checkbox"
                  checked={accepted}
                  onChange={(e) => setAccepted(e.target.checked)}
                />
                I reviewed the supplier total, traveler names and
                change/cancellation terms.
              </label>
              <label className="trv-check">
                <input
                  type="checkbox"
                  checked={notify}
                  onChange={(e) => setNotify(e.target.checked)}
                />
                Permit reservation updates through connected BChat services.
              </label>
              <div className="trv-actions">
                <button
                  type="button"
                  onClick={() => {
                    setQuote(null);
                    setTab("search");
                  }}
                >
                  Back to search
                </button>
                <button
                  className="trv-primary"
                  disabled={busy || !accepted || !quote.checkout?.ready}
                >
                  <Wallet size={16} />
                  Continue to BPay
                </button>
              </div>
              {!quote.checkout?.ready && (
                <p className="trv-notice">
                  Your quote remains available until it expires. Checkout must
                  be ready before payment can begin.
                </p>
              )}
            </form>
          </section>
        )}
        {tab === "bookings" && (
          <section>
            <div className="trv-section-heading">
              <div>
                <span className="trv-kicker">ONE DASHBOARD</span>
                <h2>Every reservation, with a clear status.</h2>
              </div>
              <button
                disabled={busy || !user}
                onClick={() => void run(() => refresh())}
              >
                <RefreshCcw size={15} />
                Refresh bookings
              </button>
            </div>
            <div className="trv-filter-bar">
              <label>
                Find a reservation
                <input
                  value={bookingSearch}
                  onChange={(e) => setBookingSearch(e.target.value)}
                  placeholder="Destination, service or supplier reference"
                />
              </label>
              <label>
                Status
                <select
                  value={bookingFilter}
                  onChange={(e) => setBookingFilter(e.target.value)}
                >
                  {[
                    "all",
                    "confirmed",
                    "payment_pending",
                    "supplier_pending",
                    "cancelled",
                    "refunded",
                    "refund_pending",
                    "supplier_unknown",
                    "refund_attention",
                  ].map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
            </div>
            {bookings
              .filter(
                (b) =>
                  (bookingFilter === "all" || b.state === bookingFilter) &&
                  [b.offer.title, b.reference, b.id]
                    .join(" ")
                    .toLowerCase()
                    .includes(bookingSearch.toLowerCase()),
              )
              .map((b) => (
                <article className="trv-card trv-booking" key={b.id}>
                  <div className="trv-section-heading">
                    <div>
                      <span className={"trv-status " + b.state}>
                        {b.state.replaceAll("_", " ")}
                      </span>
                      <h3>{b.offer.title}</h3>
                      <p>
                        {b.reference
                          ? "Supplier reference: " + b.reference
                          : "No supplier confirmation has been issued."}
                      </p>
                    </div>
                    <strong>
                      {priceText(b.offer.totalMinor, b.offer.currency)}
                    </strong>
                  </div>
                  {b.error && <p className="trv-notice">{b.error}</p>}
                  <div className="trv-actions">
                    <button
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          await request("reconcile", "POST", { id: b.id });
                          await refresh();
                        })
                      }
                    >
                      Verify payment & supplier status
                    </button>
                    {b.state === "confirmed" && (
                      <>
                        <button
                          disabled={busy}
                          onClick={() =>
                            void run(async () =>
                              setCancel({
                                reservationId: b.id,
                                ...(await request("cancel-quote", "POST", {
                                  id: b.id,
                                })),
                              }),
                            )
                          }
                        >
                          Review cancellation
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => {
                            setChange({ id: b.id, request: "", quote: null });
                          }}
                        >
                          Request a modification
                        </button>
                        <button
                          onClick={() => {
                            setReview({ ...review, id: b.id });
                            setTab("support");
                          }}
                        >
                          Write a verified review
                        </button>
                      </>
                    )}
                    {b.receipt && (
                      <details className="trv-receipt">
                        <summary>Verified BPay payment receipt</summary>
                        <dl>
                          <dt>Reference</dt>
                          <dd>{b.receipt.reference}</dd>
                          <dt>Amount</dt>
                          <dd>
                            {priceText(
                              b.receipt.amountMinor,
                              b.receipt.currency,
                            )}
                          </dd>
                          <dt>Captured</dt>
                          <dd>
                            {b.receipt.capturedAt
                              ? new Date(b.receipt.capturedAt).toLocaleString()
                              : "Verified by BPay"}
                          </dd>
                          <dt>Mode</dt>
                          <dd>
                            {b.receipt.test
                              ? "Processor test transaction"
                              : "Live payment"}
                          </dd>
                        </dl>
                      </details>
                    )}
                    {b.checkinURL && (
                      <a href={b.checkinURL} target="_blank" rel="noreferrer">
                        Airline check-in ↗
                      </a>
                    )}
                    {b.receiptURL && (
                      <a href={b.receiptURL} target="_blank" rel="noreferrer">
                        BPay receipt ↗
                      </a>
                    )}
                    <a
                      href={links(b.offer).weather}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Destination weather ↗
                    </a>
                    <a
                      href={links(b.offer).maps}
                      target="_blank"
                      rel="noreferrer"
                    >
                      BMap ↗
                    </a>
                    <button
                      onClick={() =>
                        download(b, "bazaara-reservation-" + b.id + ".json")
                      }
                    >
                      Export record
                    </button>
                  </div>
                  {b.documents?.length > 0 && (
                    <div className="trv-documents">
                      <h4>Supplier-issued travel documents</h4>
                      {b.documents.map((d: any, i: number) => (
                        <div key={i}>
                          <span>
                            {d.type} · {d.reference}
                          </span>
                          {d.qrURL && (
                            <a href={d.qrURL} target="_blank" rel="noreferrer">
                              Open supplier QR voucher ↗
                            </a>
                          )}
                          {d.url && (
                            <a href={d.url} target="_blank" rel="noreferrer">
                              Open issued document ↗
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              ))}
            {!bookings.length && (
              <div className="trv-empty">
                <Ticket size={34} />
                <h3>Your bookings will appear here.</h3>
                <p>
                  A local reservation ID is never presented as an airline or
                  hotel confirmation.
                </p>
              </div>
            )}
            {cancel && (
              <section
                className="trv-review"
                aria-label="Review cancellation quote"
              >
                <h3>Review this cancellation</h3>
                <p>
                  Supplier refund:{" "}
                  {cancel.refundMinor == null
                    ? "Amount requires supplier review"
                    : priceText(cancel.refundMinor, cancel.currency)}{" "}
                  · refund destination {cancel.refundTo || "supplier policy"}
                </p>
                <p>
                  Expires {new Date(cancel.expiresAt).toLocaleString()}.
                  Supplier cancellation and the customer’s BPay refund are
                  tracked separately.
                </p>
                <button onClick={() => setCancel(null)}>
                  Keep reservation
                </button>
                <button
                  disabled={busy || cancel.refundMinor == null}
                  onClick={() =>
                    void run(async () => {
                      await request("cancel-confirm", "POST", {
                        id: cancel.reservationId,
                        quoteId: cancel.id,
                        confirm: true,
                      });
                      setCancel(null);
                      await refresh();
                    })
                  }
                >
                  Confirm cancellation & eligible refund
                </button>
              </section>
            )}
            {change && (
              <section className="trv-review">
                <h3>Request a change</h3>
                <label>
                  Requested dates, guests or services
                  <textarea
                    value={change.request}
                    maxLength={4000}
                    onChange={(e) =>
                      setChange({ ...change, request: e.target.value })
                    }
                  />
                </label>
                <button
                  disabled={busy}
                  onClick={() =>
                    void run(async () =>
                      setChange({
                        ...change,
                        quote: await request("change-quote", "POST", {
                          id: change.id,
                          request: change.request,
                        }),
                      }),
                    )
                  }
                >
                  Get supplier change quote
                </button>
                {change.quote && (
                  <>
                    <p>
                      {change.quote.description ||
                        "Supplier modification quote"}
                      <br />
                      Additional amount:{" "}
                      {priceText(
                        change.quote.additionalMinor,
                        change.quote.currency,
                      )}
                      <br />
                      Expires{" "}
                      {new Date(change.quote.expiresAt).toLocaleString()}
                    </p>
                    <button
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          await request("change-confirm", "POST", {
                            id: change.id,
                            quoteId: change.quote.id,
                            confirm: true,
                          });
                          setChange(null);
                          await refresh();
                        })
                      }
                    >
                      Confirm reviewed modification
                    </button>
                  </>
                )}
                <button onClick={() => setChange(null)}>Close</button>
              </section>
            )}
          </section>
        )}
        {tab === "itinerary" && (
          <section>
            <div className="trv-section-heading">
              <div>
                <span className="trv-kicker">TRAVEL, TOGETHER</span>
                <h2>Your trip, day by day.</h2>
                <p>
                  Supplier-confirmed reservations appear automatically from the
                  shared Booking service.
                </p>
              </div>
              <button
                disabled={busy || !user}
                onClick={() => void run(() => refresh())}
              >
                Refresh itinerary
              </button>
            </div>
            <div className="trv-itinerary">
              {confirmed
                .slice()
                .sort((a, b) =>
                  (a.offer.departure || a.query.start || "").localeCompare(
                    b.offer.departure || b.query.start || "",
                  ),
                )
                .map((b) => (
                  <article key={b.id}>
                    <CalendarDays size={21} />
                    <div>
                      <small>
                        {b.offer.departure ||
                          b.query.start ||
                          "Date from supplier"}{" "}
                        · {b.offer.category}
                      </small>
                      <h3>{b.offer.title}</h3>
                      <p>Confirmed by supplier · {b.reference}</p>
                      <a href={links(b.offer).maps}>View in BMap ↗</a>
                      <a href={links(b.offer).weather}>Check weather ↗</a>
                    </div>
                    <strong>
                      {priceText(b.offer.totalMinor, b.offer.currency)}
                    </strong>
                  </article>
                ))}
            </div>
            {!confirmed.length && (
              <p className="trv-subtle">
                No supplier-confirmed reservations yet. You can still create and
                share a planning itinerary below.
              </p>
            )}
            <section className="trv-card">
              <h3>Group trips & planning</h3>
              <div className="trv-form-grid">
                <label>
                  New trip name
                  <input
                    value={groupTitle}
                    maxLength={120}
                    onChange={(e) => setGroupTitle(e.target.value)}
                  />
                </label>
                <button
                  disabled={busy || !user}
                  onClick={() =>
                    void run(async () => {
                      await request("groups", "POST", { title: groupTitle });
                      setGroupTitle("");
                      await refresh();
                    })
                  }
                >
                  <Plus size={16} />
                  Create trip
                </button>
                <label>
                  Invitation token
                  <input
                    value={joinToken}
                    maxLength={100}
                    onChange={(e) => setJoinToken(e.target.value)}
                  />
                </label>
                <button
                  disabled={busy || !user}
                  onClick={() =>
                    void run(async () => {
                      await request("join", "POST", { token: joinToken });
                      setJoinToken("");
                      await refresh();
                    })
                  }
                >
                  Join shared trip
                </button>
              </div>
              <label>
                Choose trip
                <select
                  aria-label="Group trip"
                  value={activeGroup}
                  onChange={(e) => setActiveGroup(e.target.value)}
                >
                  <option value="">Select a trip</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.title} · {g.permission}
                    </option>
                  ))}
                </select>
              </label>
              {trip && (
                <>
                  <div className="trv-actions">
                    <button
                      disabled={busy || trip.permission !== "owner"}
                      onClick={() =>
                        void run(async () =>
                          setInvite(
                            (
                              await request("invite", "POST", {
                                id: trip.id,
                                permission: "view",
                              })
                            ).token,
                          ),
                        )
                      }
                    >
                      Create view invitation
                    </button>
                    <button
                      disabled={busy || trip.permission !== "owner"}
                      onClick={() =>
                        void run(async () =>
                          setInvite(
                            (
                              await request("invite", "POST", {
                                id: trip.id,
                                permission: "edit",
                              })
                            ).token,
                          ),
                        )
                      }
                    >
                      Create edit invitation
                    </button>
                    <button
                      onClick={() => download(trip, "bazaara-trip-plan.json")}
                    >
                      Export trip
                    </button>
                  </div>
                  {invite && (
                    <label>
                      Single-use invitation token · expires in 24 hours
                      <input readOnly value={invite} />
                    </label>
                  )}
                  {trip.plans.map((p: any, i: number) => (
                    <article className="trv-plan" key={i}>
                      <small>{p.date}</small>
                      <h4>{p.title}</h4>
                      <p>{p.notes}</p>{p.address&&<p>{p.address}</p>}
                    </article>
                  ))}
                  <div className="trv-form-grid">
                    <label>
                      Activity
                      <input
                        value={plan.title}
                        maxLength={200}
                        onChange={(e) =>
                          setPlan({ ...plan, title: e.target.value })
                        }
                      />
                    </label>
                    <label>
                      Date
                      <input
                        type="date"
                        value={plan.date}
                        onChange={(e) =>
                          setPlan({ ...plan, date: e.target.value })
                        }
                      />
                    </label>
                    <label>Address for Auto navigation<input value={plan.address} maxLength={240} onChange={e=>setPlan({...plan,address:e.target.value})}/></label>
                    <label>
                      Notes
                      <textarea
                        value={plan.notes}
                        maxLength={4000}
                        onChange={(e) =>
                          setPlan({ ...plan, notes: e.target.value })
                        }
                      />
                    </label>
                    <button
                      disabled={busy || trip.permission === "view"}
                      onClick={() =>
                        void run(async () => {
                          await request("plans", "POST", {
                            id: trip.id,
                            revision: trip.revision,
                            plans: [...trip.plans, plan],
                          });
                          setPlan({ ...plan, title: "", notes: "",address:"" });
                          await refresh();
                        })
                      }
                    >
                      Add to reviewed itinerary
                    </button>
                  </div>
                </>
              )}
            </section>
          </section>
        )}
        {tab === "tracking" && (
          <section className="trv-card">
            <h2>Keep an eye on your fare.</h2>
            <p>
              Price histories use actual provider checks. Missing checks are
              never replaced with made-up prices. The Booking service must stay
              running for background checks.
            </p>
            <button
              disabled={busy || !user}
              onClick={() =>
                void run(async () =>
                  setWatches((await request("watches")).watches),
                )
              }
            >
              Refresh watched searches
            </button>
            {watches.map((w) => (
              <article className="trv-watch" key={w.id}>
                <h3>
                  {w.query.slices
                    ?.map((s: any) => s.origin + " → " + s.destination)
                    .join(" · ") || w.query.destination}
                </h3>
                <p>
                  Last checked:{" "}
                  {w.lastChecked
                    ? new Date(w.lastChecked).toLocaleString()
                    : "Not checked yet"}
                </p>
                <PriceChart
                  label="Recorded fare prices"
                  points={w.history.map((p: any) => ({
                    label: new Date(p.at).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                    }),
                    value: p.amountMinor,
                    currency: p.currency,
                  }))}
                />
                <div className="trv-price-history">
                  {w.history.map((p: any, i: number) => (
                    <div key={i}>
                      <span>{new Date(p.at).toLocaleDateString()}</span>
                      <strong>{priceText(p.amountMinor, p.currency)}</strong>
                    </div>
                  ))}
                </div>
                <div className="trv-actions">
                  <button
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await request("watch-check", "POST", { id: w.id });
                        await refresh();
                      })
                    }
                  >
                    Check current fare
                  </button>
                  <button
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await request("watches", "DELETE", { id: w.id });
                        await refresh();
                      })
                    }
                  >
                    Remove watch
                  </button>
                </div>
              </article>
            ))}
            <h3>Travel update inbox</h3>
            {events.map((e) => (
              <article className="trv-plan" key={e.id}>
                <small>{new Date(e.at).toLocaleString()}</small>
                <h4>{e.type.replaceAll(".", " ")}</h4>
                <p>{e.data.title}</p>
                {e.data.current != null && (
                  <p>
                    {priceText(e.data.previous, e.data.currency)} →{" "}
                    {priceText(e.data.current, e.data.currency)}
                  </p>
                )}
              </article>
            ))}
          </section>
        )}
        {tab === "nova" && (
          <section className="trv-card trv-nova">
            <Sparkles size={30} />
            <h2>A little help from Nova.</h2>
            <p>
              Nova compares only the supplier offers you have loaded. It
              proposes an option for review and never pays or books by itself.
            </p>
            <label>
              Ask about your options
              <textarea
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                maxLength={1500}
                placeholder="Find the cheapest nonstop option"
              />
            </label>
            <button
              className="trv-primary"
              onClick={() => setAnswer(novaTravel(question, offers))}
            >
              Compare supplied offers
            </button>
            {answer && (
              <div className="trv-review">
                <p>{answer.text}</p>
                {answer.proposedOffer && (
                  <a href={toBooking(answer.proposedOffer)}>
                    Review proposed offer in Booking ↗
                  </a>
                )}
              </div>
            )}
            <section className="trv-operations">
              <h3>Flight status, airport guides & travel requirements</h3>
              <label>
                Verified information source
                <select
                  value={operationKind}
                  onChange={(e) => setOperationKind(e.target.value)}
                >
                  <option value="flight-status">
                    Live flight status & disruptions
                  </option>
                  <option value="airport-guide">
                    Airport guide & connections
                  </option>
                  <option value="requirements">
                    Passport, visa & transit requirements
                  </option>
                </select>
              </label>
              <label>
                Flight, airport, nationality or destination
                <input
                  value={operationQuery}
                  onChange={(e) => setOperationQuery(e.target.value)}
                  maxLength={300}
                />
              </label>
              <button
                disabled={busy || !user}
                onClick={() =>
                  void run(async () =>
                    setOperations(
                      await request("operations", "POST", {
                        kind: operationKind,
                        query: operationQuery,
                      }),
                    ),
                  )
                }
              >
                Retrieve verified source data
              </button>
              <p className="trv-subtle">
                Visa and transit guidance needs current nationality, itinerary
                and verified sources. No requirements are inferred from a sample
                country name.
              </p>
            </section>
          </section>
        )}
        {seats && (
          <section
            className="trv-card"
            aria-label="Supplier seat maps and baggage"
          >
            <div className="trv-section-heading">
              <div>
                <span className="trv-kicker">SUPPLIER ANCILLARIES</span>
                <h3>{seats.title}</h3>
              </div>
              <button
                aria-label="Close seat selection"
                onClick={() => setSeats(null)}
              >
                <X size={18} />
              </button>
            </div>
            <p className="trv-subtle">
              Seats and baggage are available only when returned by the
              supplier. The full price is rechecked in Booking. Review any
              exit-row and passenger eligibility rules.
            </p>
            <label>
              Choose traveler
              <select
                aria-label="Seat traveler"
                value={seatPassenger}
                onChange={(e) => setSeatPassenger(Number(e.target.value))}
              >
                {Array.from(
                  {
                    length: Math.max(
                      1,
                      ...seats.data.catalog
                        .filter((s: any) => s.type === "seat")
                        .map((s: any) => (s.passengerIndex || 0) + 1),
                    ),
                  },
                  (_, i) => (
                    <option key={i} value={i}>
                      Traveler {i + 1}
                    </option>
                  ),
                )}
              </select>
            </label>
            {seats.data.seatMaps?.map((map: any, i: number) => (
              <section className="trv-seat-map" key={i}>
                <h4>Flight segment {i + 1}</h4>
                {map.cabins.map((c: any, k: number) => (
                  <div className="trv-cabin" key={k}>
                    {c.rows.map((row: any, j: number) => (
                      <div className="trv-seat-row" key={j}>
                        {row.sections.map((section: any, n: number) => (
                          <div key={n}>
                            {section.elements.map((el: any, z: number) => {
                              if (el.type !== "seat")
                                return (
                                  <span className="trv-seat-gap" key={z}>
                                    {el.type === "exit_row" ? "Exit" : ""}
                                  </span>
                                );
                              const service = seats.data.catalog.find(
                                  (s: any) =>
                                    el.services.includes(s.id) &&
                                    s.passengerIndex === seatPassenger,
                                ),
                                selected =
                                  selectedServices[seats.offerId] || [],
                                chosen =
                                  service &&
                                  selected.some((s) => s.id === service.id),
                                taken = selected.some((s) => {
                                  const found = seats.data.catalog.find(
                                    (v: any) => v.id === s.id,
                                  );
                                  return (
                                    found?.segmentId === map.segmentId &&
                                    found?.designator === el.designator &&
                                    found?.passengerIndex !== seatPassenger
                                  );
                                });
                              return (
                                <button
                                  key={z}
                                  className={
                                    "trv-seat " + (chosen ? "selected" : "")
                                  }
                                  aria-pressed={!!chosen}
                                  disabled={!service || taken}
                                  title={
                                    service
                                      ? service.label +
                                        " · " +
                                        priceText(
                                          service.amountMinor,
                                          service.currency,
                                        )
                                      : "Not available for this traveler"
                                  }
                                  onClick={() => {
                                    if (!service) return;
                                    setSelectedServices((v) => {
                                      const current = v[seats.offerId] || [];
                                      return {
                                        ...v,
                                        [seats.offerId]: chosen
                                          ? current.filter(
                                              (x) => x.id !== service.id,
                                            )
                                          : [
                                              ...current.filter((x) => {
                                                const old =
                                                  seats.data.catalog.find(
                                                    (s: any) => s.id === x.id,
                                                  );
                                                return !(
                                                  old?.type === "seat" &&
                                                  old.passengerIndex ===
                                                    seatPassenger &&
                                                  old.segmentId ===
                                                    map.segmentId
                                                );
                                              }),
                                              { id: service.id, quantity: 1 },
                                            ],
                                      };
                                    });
                                  }}
                                >
                                  {el.designator}
                                </button>
                              );
                            })}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                ))}
              </section>
            ))}
            {!seats.data.catalog.length && (
              <p>
                No seats or additional baggage were returned for this offer.
              </p>
            )}
            <div className="trv-baggage">
              {seats.data.catalog
                .filter((s: any) => s.type === "baggage")
                .map((s: any) => (
                  <label key={s.id}>
                    {s.label} · {priceText(s.amountMinor, s.currency)} each
                    <select
                      value={
                        selectedServices[seats.offerId]?.find(
                          (v) => v.id === s.id,
                        )?.quantity || 0
                      }
                      onChange={(e) =>
                        setSelectedServices((v) => ({
                          ...v,
                          [seats.offerId]: [
                            ...(v[seats.offerId] || []).filter(
                              (x) => x.id !== s.id,
                            ),
                            ...(Number(e.target.value) > 0
                              ? [{ id: s.id, quantity: Number(e.target.value) }]
                              : []),
                          ],
                        }))
                      }
                    >
                      {Array.from({ length: s.maxQuantity + 1 }, (_, i) => (
                        <option key={i} value={i}>
                          {i}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
            </div>
            <p>
              Selected extras:{" "}
              {priceText(
                (selectedServices[seats.offerId] || []).reduce((n, choice) => {
                  const s = seats.data.catalog.find(
                    (s: any) => s.id === choice.id,
                  );
                  return n + (s ? s.amountMinor * choice.quantity : 0);
                }, 0),
                seats.data.catalog[0]?.currency || "NGN",
              )}
            </p>
            <a className="trv-primary" href={toBooking(seats.offerId)}>
              Review fare & selected extras in Booking ↗
            </a>
          </section>
        )}
        {operations && (
          <section className="trv-card">
            <div className="trv-section-heading">
              <h3>Connected provider response</h3>
              <button
                aria-label="Close provider information"
                onClick={() => setOperations(null)}
              >
                <X size={18} />
              </button>
            </div>
            <p>{operations.summary}</p>
            <div className="trv-operation-items">
              {operations.items?.map((item: any, i: number) => (
                <article key={i}>
                  <h4>{item.title}</h4>
                  <p>{item.detail}</p>
                  {item.url && (
                    <a href={item.url} target="_blank" rel="noreferrer">
                      Open verified source ↗
                    </a>
                  )}
                </article>
              ))}
            </div>
            <p>
              {operations.source} · Updated{" "}
              {new Date(operations.updatedAt).toLocaleString()}
            </p>
            {operations.sourceURL && (
              <a href={operations.sourceURL} target="_blank" rel="noreferrer">
                Provider source ↗
              </a>
            )}
            <p className="trv-subtle">
              Check the provider source and update time before relying on
              operational or entry information.
            </p>
          </section>
        )}
        {tab === "support" && (
          <section className="trv-card">
            <h2>Help, with the whole picture.</h2>
            <p>
              Open a support case for booking, cancellation, refund or
              disruption issues. A human support connection must be configured
              before live assistance is available.
            </p>
            <label>
              Describe the issue
              <textarea
                value={supportText}
                maxLength={4000}
                onChange={(e) => setSupportText(e.target.value)}
              />
            </label>
            <button
              disabled={busy || !user || !supportText.trim()}
              onClick={() =>
                void run(async () => {
                  const response = await request("support", "POST", {
                    message: supportText,
                  });
                  setSupportText("");
                  await refresh();
                  setNotice(
                    response.delivery === "acknowledged"
                      ? "Support acknowledged your case."
                      : response.delivery === "needs_retry"
                        ? "Case saved. The support service did not acknowledge it; contact support before retrying."
                        : "Case saved on the Booking server. Human support is not connected.",
                  );
                })
              }
            >
              Create support case
            </button>
            {cases.map((c) => (
              <article className="trv-plan" key={c.id}>
                <b>
                  {c.id} · {c.status}
                </b>
                <p>{c.message}</p>
                <small>
                  {c.delivery === "acknowledged"
                    ? "Support reference: " + c.externalReference
                    : c.delivery === "needs_retry"
                      ? "Delivery needs review"
                      : "Saved in Booking"}
                </small>
                {c.supportURL && (
                  <a href={c.supportURL} target="_blank" rel="noreferrer">
                    Open support case ↗
                  </a>
                )}
              </article>
            ))}
            <section className="trv-review">
              <h3>Review a completed reservation</h3>
              <label>
                Reservation
                <select
                  value={review.id}
                  onChange={(e) => setReview({ ...review, id: e.target.value })}
                >
                  <option value="">Choose a confirmed reservation</option>
                  {confirmed.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.offer.title}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Rating
                <select
                  value={review.rating}
                  onChange={(e) =>
                    setReview({ ...review, rating: Number(e.target.value) })
                  }
                >
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
              <label>
                Your review
                <textarea
                  value={review.text}
                  onChange={(e) =>
                    setReview({ ...review, text: e.target.value })
                  }
                  maxLength={4000}
                />
              </label>
              <label>
                Optional HTTPS photo link
                <input
                  value={review.photoURL}
                  onChange={(e) =>
                    setReview({ ...review, photoURL: e.target.value })
                  }
                />
              </label>
              <button
                disabled={busy || !review.id}
                onClick={() =>
                  void run(async () => {
                    await request("reviews", "POST", review);
                    setNotice("Verified reservation review saved.");
                  })
                }
              >
                Submit verified review
              </button>
            </section>
          </section>
        )}
        <footer className="trv-footer">
          <b>Bazaara.</b>
          <p>Separate apps. Connected journeys.</p>
          <a href={href("workspace")}>Workspace ↗</a>
          <a href={href("bchat")}>BChat ↗</a>
          {mode === "booking" ? (
            <a href="/">Existing sample records ↗</a>
          ) : (
            <a href={"/internet/" + mode + "/notes"}>Earlier saved notes ↗</a>
          )}
        </footer>
      </main>
    </div>
  );
}

/* BAZAARA_PLATFORM_SYNC_ACCESS_V1 */
