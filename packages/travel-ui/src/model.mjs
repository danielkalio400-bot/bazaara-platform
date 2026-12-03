export const CATEGORIES = [
  "flights",
  "stays",
  "cars",
  "experiences",
  "appointments",
  "restaurants",
  "events",
];
export const CURRENCIES = [
  "NGN",
  "USD",
  "GBP",
  "EUR",
  "CAD",
  "GHS",
  "KES",
  "ZAR",
  "AED",
  "JPY",
];
export const STAY_AMENITIES = {
  wifi: "Wi-Fi",
  parking: "Parking",
  pool: "Pool",
  gym: "Fitness centre",
  spa: "Spa",
  air_conditioning: "Air conditioning",
  accessible_room: "Accessible room listed",
  step_free_access: "Step-free access listed",
  airport_shuttle: "Airport shuttle",
  kitchen: "Kitchen",
  pet_friendly: "Pet friendly",
  restaurant: "Restaurant",
};
export const STAY_TYPES = {
  hotel: "Hotel",
  apartment: "Apartment",
  resort: "Resort",
  hostel: "Hostel",
  guesthouse: "Guesthouse",
  other: "Other accommodation",
};
export const fail = (message, status = 400) =>
  Object.assign(Error(message), { status });
export const clean = (value, max = 200) =>
  typeof value === "string"
    ? value
        .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "")
        .trim()
        .slice(0, max)
    : "";
export function isoDate(value) {
  return (
    typeof value === "string" &&
    /^\d{4}-\d\d-\d\d$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}
export function safeURL(value) {
  try {
    const u = new URL(value);
    return u.protocol === "https:" && !u.username && !u.password
      ? u.href
      : null;
  } catch {
    return null;
  }
}
export function moneyMinor(value, currency) {
  if (
    !/^[A-Z]{3}$/.test(currency) ||
    (typeof Intl.supportedValuesOf === "function" &&
      !Intl.supportedValuesOf("currency").includes(currency))
  )
    throw fail("Invalid offer currency.", 502);
  let decimals;
  try {
    decimals = new Intl.NumberFormat("en", {
      style: "currency",
      currency,
    }).resolvedOptions().maximumFractionDigits;
  } catch {
    throw fail("Invalid offer currency.", 502);
  }
  if (
    typeof value !== "string" ||
    !/^\d{1,12}(?:\.\d{1,3})?$/.test(value) ||
    !/^0*$/.test((value.split(".")[1] || "").slice(decimals))
  )
    throw fail("Invalid supplier price.", 502);
  const [whole, fraction = ""] = value.split("."),
    amount =
      Number(whole) * 10 ** decimals +
      Number(fraction.slice(0, decimals).padEnd(decimals, "0"));
  if (!Number.isSafeInteger(amount) || amount < 0 || amount > 1e14)
    throw fail("Supplier price exceeds the supported range.", 502);
  return amount;
}
export function priceText(minor, currency, locale = "en-NG") {
  if (!Number.isSafeInteger(minor)) return "Unavailable";
  try {
    const fmt = new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      maximumFractionDigits: new Intl.NumberFormat("en", {
        style: "currency",
        currency,
      }).resolvedOptions().maximumFractionDigits,
    });
    return fmt.format(
      minor / 10 ** fmt.resolvedOptions().maximumFractionDigits,
    );
  } catch {
    return currency + " " + minor;
  }
}
export function searchInput(raw, now = Date.now()) {
  if (!raw || !CATEGORIES.includes(raw.category))
    throw fail("Choose a supported reservation category.");
  const currency = CURRENCIES.includes(raw.currency) ? raw.currency : "NGN",
    category = raw.category;
  if (category === "flights") {
    if (
      !Array.isArray(raw.slices) ||
      raw.slices.length < 1 ||
      raw.slices.length > 6
    )
      throw fail("Choose one to six flight legs.");
    let previous = "";
    const slices = raw.slices.map((s) => {
      if (
        !s ||
        !/^([A-Z]{3})$/.test(s.origin) ||
        !/^([A-Z]{3})$/.test(s.destination) ||
        s.origin === s.destination ||
        !isoDate(s.date) ||
        s.date < new Date(now).toISOString().slice(0, 10) ||
        s.date > new Date(now + 366 * 86400000).toISOString().slice(0, 10) ||
        s.date < previous
      )
        throw fail(
          "Use different IATA airports/cities and valid, ordered future dates.",
        );
      previous = s.date;
      return { origin: s.origin, destination: s.destination, date: s.date };
    });
    const adults = raw.adults ?? 1,
      ages = raw.childAges ?? [];
    if (
      !Number.isInteger(adults) ||
      adults < 1 ||
      adults > 9 ||
      !Array.isArray(ages) ||
      ages.length + adults > 9 ||
      ages.some((a) => !Number.isInteger(a) || a < 0 || a > 17)
    )
      throw fail("Choose up to nine travelers with valid child ages.");
    if (
      !["economy", "premium_economy", "business", "first"].includes(raw.cabin)
    )
      throw fail("Choose a supported cabin.");
    return {
      category,
      currency,
      slices,
      adults,
      childAges: ages,
      cabin: raw.cabin,
      nearby: raw.nearby === true,
    };
  }
  const destination = clean(raw.destination, 200),
    start = raw.start,
    end = raw.end || start,
    guests = raw.guests ?? 1,
    rooms = raw.rooms ?? 1;
  if (
    !destination ||
    !isoDate(start) ||
    !isoDate(end) ||
    start < new Date(now).toISOString().slice(0, 10) ||
    end < start ||
    Date.parse(end) - Date.parse(start) > 90 * 86400000 ||
    !Number.isInteger(guests) ||
    guests < 1 ||
    guests > 20 ||
    !Number.isInteger(rooms) ||
    rooms < 1 ||
    rooms > 8
  )
    throw fail("Choose a destination, future dates and a valid party size.");
  if (category === "stays" && start === end)
    throw fail("Choose a checkout date after check-in.");
  return {
    category,
    currency,
    destination,
    start,
    end,
    guests,
    rooms,
    ...(Number.isFinite(raw.lat) &&
    Math.abs(raw.lat) <= 90 &&
    Number.isFinite(raw.lon) &&
    Math.abs(raw.lon) <= 180
      ? { lat: raw.lat, lon: raw.lon }
      : {}),
  };
}
export function flightDuration(value) {
  if (typeof value !== "string") return null;
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(
    value,
  );
  return match
    ? Number(match[1] || 0) * 1440 +
        Number(match[2] || 0) * 60 +
        Number(match[3] || 0) +
        Number(match[4] || 0) / 60
    : null;
}
export function filterOffers(
  offers,
  {
    stops = 9,
    airline = "",
    maxMinutes = 100000,
    checked = false,
    sort = "best",
    refundable = false,
    departureStart = "00:00",
    departureEnd = "23:59",
    breakfast = false,
    accessible = false,
    minReviewScore = 0,
    minStars = 0,
    propertyType = "",
    amenity = "",
  } = {},
) {
  return offers
    .filter(
      (o) =>
        (o.stops ?? 0) <= Number(stops) &&
        (!airline || o.airlines?.includes(airline)) &&
        (o.durationMinutes ?? 0) <= Number(maxMinutes) &&
        (!checked || o.checkedBags >= 1) &&
        (!refundable || o.refundable === true) &&
        (o.category !== "stays" ||
          ((!breakfast || o.stay?.breakfastIncluded === true) &&
            (!accessible || o.stay?.amenities?.includes("accessible_room")) &&
            (!minReviewScore ||
              (o.stay?.review?.score ?? -1) >= Number(minReviewScore)) &&
            (!minStars || (o.stay?.starRating ?? 0) >= Number(minStars)) &&
            (!propertyType || o.stay?.propertyType === propertyType) &&
            (!amenity || o.stay?.amenities?.includes(amenity)))) &&
        (!o.departure ||
          (o.departure.slice(11, 16) >= departureStart &&
            o.departure.slice(11, 16) <= departureEnd)),
    )
    .slice()
    .sort((a, b) => {
      if (a.currency !== b.currency)
        return a.currency.localeCompare(b.currency);
      if (sort === "quickest")
        return (
          (a.durationMinutes ?? Infinity) - (b.durationMinutes ?? Infinity)
        );
      if (sort === "cheapest") return a.totalMinor - b.totalMinor;
      return (
        a.totalMinor +
        (a.durationMinutes || 0) * 100 +
        (a.stops || 0) * 5000 -
        (b.totalMinor + (b.durationMinutes || 0) * 100 + (b.stops || 0) * 5000)
      );
    });
}
export function validateTravelers(raw, count) {
  if (!Array.isArray(raw) || raw.length !== count || raw.length > 20)
    throw fail("Enter the required travelers.");
  return raw.map((p) => {
    if (
      !p ||
      !clean(p.givenName, 80) ||
      !clean(p.familyName, 80) ||
      !["mr", "mrs", "ms", "miss", "dr", "mx"].includes(p.title) ||
      !["m", "f"].includes(p.gender) ||
      !isoDate(p.bornOn) ||
      p.bornOn > new Date().toISOString().slice(0, 10)
    )
      throw fail(
        "Enter each traveler’s legal name, date of birth and supplier-required details.",
      );
    return {
      givenName: clean(p.givenName, 80),
      familyName: clean(p.familyName, 80),
      title: p.title,
      gender: p.gender,
      bornOn: p.bornOn,
    };
  });
}
export function calendarShift(query, days) {
  const date = (s) =>
    new Date(Date.parse(s) + days * 86400000).toISOString().slice(0, 10);
  return {
    ...query,
    slices: query.slices.map((s) => ({ ...s, date: date(s.date) })),
  };
}
export function novaTravel(text, offers) {
  const q = clean(text, 1500).toLowerCase();
  let chosen = filterOffers(offers, {
    sort: q.includes("cheapest")
      ? "cheapest"
      : q.includes("fast")
        ? "quickest"
        : "best",
    stops: q.includes("nonstop") || q.includes("non-stop") ? 0 : 9,
    refundable: q.includes("refundable"),
  });
  return {
    text: chosen.length
      ? "I found " +
        chosen.length +
        " matching supplied offers. " +
        chosen[0].title +
        " is " +
        priceText(chosen[0].totalMinor, chosen[0].currency) +
        ". Review fare rules, baggage and the supplier’s final quote before booking."
      : "No matching supplied offers are available. Connect inventory or change your search. Nova has not invented prices or booked anything.",
    proposedOffer: chosen[0]?.id || null,
  };
}

export function convertMinor(amount, base, target, rate) {
  if (
    !Number.isSafeInteger(amount) ||
    amount < 0 ||
    !Number.isFinite(rate) ||
    rate <= 0
  )
    throw Error("Invalid display conversion.");
  const digits = (c) =>
    new Intl.NumberFormat("en", {
      style: "currency",
      currency: c,
    }).resolvedOptions().maximumFractionDigits;
  const converted = Math.round(
    (amount / 10 ** digits(base)) * rate * 10 ** digits(target),
  );
  if (!Number.isSafeInteger(converted))
    throw Error("The converted display amount exceeds the supported range.");
  return converted;
}
