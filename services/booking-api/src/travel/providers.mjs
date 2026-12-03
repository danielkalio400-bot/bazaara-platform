import { duffelAncillaries, validateAncillaries } from "./ancillaries.mjs";
import {
  fail,
  clean,
  safeURL,
  moneyMinor,
  flightDuration,
  STAY_AMENITIES,
  STAY_TYPES,
} from "../../../../packages/travel-ui/src/model.mjs";
export function origin(value) {
  let u;
  try {
    u = new URL(value);
  } catch {
    throw fail("A travel service needs configuration.", 503);
  }
  if (
    u.username ||
    u.password ||
    u.search ||
    u.hash ||
    u.pathname !== "/" ||
    (u.protocol !== "https:" &&
      !(
        u.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)
      ))
  )
    throw fail("A travel service origin is invalid.", 503);
  return u.origin;
}
export async function requestJSON(
  url,
  { method = "GET", body, headers = {}, fetcher = fetch, timeout = 20000 } = {},
) {
  let r;
  try {
    r = await fetcher(url, {
      method,
      headers: {
        accept: "application/json",
        ...(body ? { "content-type": "application/json" } : {}),
        ...headers,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(timeout),
    });
  } catch {
    throw fail(
      "The connected service did not return a final result. Check status before retrying a purchase.",
      503,
    );
  }
  let size = 0,
    parts = [];
  if (r.body) {
    const reader = r.body.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > 4000000) {
          await reader.cancel();
          throw fail("The connected service response is too large.", 502);
        }
        parts.push(value);
      }
    } finally {
      reader.releaseLock();
    }
  }
  if (!r.ok)
    throw fail(
      r.status === 429
        ? "The travel provider is busy. Try again later."
        : "The connected travel service could not complete this request.",
      r.status === 429 ? 429 : 502,
    );
  let data;
  try {
    data = size ? JSON.parse(Buffer.concat(parts).toString("utf8")) : {};
  } catch {
    throw fail("The connected service returned unreadable data.", 502);
  }
  return { status: r.status, data };
}
function identifier(raw) {
  if (typeof raw !== "string" || !/^[A-Za-z0-9_-]{1,160}$/.test(raw))
    throw fail("Invalid supplier reference.", 502);
  return raw;
}
function timestamp(value, required = false) {
  const at = typeof value === "string" ? Date.parse(value) : NaN;
  if (!Number.isFinite(at)) {
    if (required)
      throw fail("The supplier did not return a valid expiry.", 502);
    return null;
  }
  return new Date(at).toISOString();
}
function segment(s) {
  return {
    id: clean(s.id, 100),
    from: clean(s.origin?.iata_code, 3),
    to: clean(s.destination?.iata_code, 3),
    fromName: clean(s.origin?.name, 120),
    toName: clean(s.destination?.name, 120),
    departure: clean(s.departing_at, 40),
    arrival: clean(s.arriving_at, 40),
    fromZone: clean(s.origin?.time_zone, 80),
    toZone: clean(s.destination?.time_zone, 80),
    airline: clean(s.marketing_carrier?.name, 120),
    airlineCode: clean(s.marketing_carrier?.iata_code, 3),
    number: clean(s.marketing_carrier_flight_number, 10),
    cabin: clean(s.passengers?.[0]?.cabin_class, 40),
    baggage: (s.passengers?.[0]?.baggages || []).slice(0, 8).map((b) => ({
      type: clean(b.type, 30),
      quantity:
        Number.isInteger(b.quantity) && b.quantity >= 0 ? b.quantity : null,
    })),
  };
}
export function duffelOffer(raw) {
  const currency = raw.total_currency,
    totalMinor = moneyMinor(raw.total_amount, currency),
    slices = (raw.slices || []).slice(0, 6).map((s) => ({
      durationMinutes: flightDuration(s.duration),
      segments: (s.segments || []).slice(0, 8).map(segment),
    }));
  if (!slices.length || slices.some((s) => !s.segments.length))
    throw fail("The supplier returned an incomplete itinerary.", 502);
  const segments = slices.flatMap((s) => s.segments),
    checked = segments.flatMap((s) =>
      s.baggage.filter((b) => b.type === "checked").map((b) => b.quantity),
    );
  return {
    provider: "duffel",
    nativeId: identifier(raw.id),
    category: "flights",
    title:
      segments[0].from +
      " → " +
      segments.at(-1).to +
      " · " +
      clean(raw.owner?.name, 120),
    totalMinor,
    currency,
    baseMinor: raw.base_amount ? moneyMinor(raw.base_amount, currency) : null,
    taxMinor: raw.tax_amount ? moneyMinor(raw.tax_amount, currency) : null,
    expiresAt: timestamp(raw.expires_at, true),
    liveMode: raw.live_mode === true,
    slices,
    departure: segments[0].departure,
    arrival: segments.at(-1).arrival,
    stops: Math.max(...slices.map((s) => s.segments.length - 1)),
    durationMinutes: slices.reduce((n, s) => n + (s.durationMinutes || 0), 0),
    airlines: [...new Set(segments.map((s) => s.airline))],
    checkedBags: checked.length
      ? Math.min(...checked.filter((v) => v !== null))
      : null,
    refundable: raw.conditions?.refund_before_departure?.allowed ?? null,
    changeable: raw.conditions?.change_before_departure?.allowed ?? null,
    conditions: raw.conditions || {},
    emissionsKg: Number.isFinite(Number(raw.total_emissions_kg))
      ? Number(raw.total_emissions_kg)
      : null,
    passengerIds: (raw.passengers || [])
      .slice(0, 9)
      .map((p) => identifier(p.id)),
    instantPayment:
      raw.payment_requirements?.requires_instant_payment !== false,
    services: [],
  };
}
export function gatewayOffer(o) {
  if (
    !o ||
    !Number.isSafeInteger(o.totalMinor) ||
    o.totalMinor <= 0 ||
    o.totalMinor > 1e14 ||
    !/^[A-Z]{3}$/.test(o.currency) ||
    ![
      "flights",
      "stays",
      "cars",
      "experiences",
      "appointments",
      "restaurants",
      "events",
    ].includes(o.category)
  )
    throw fail("The supplier returned an invalid offer.", 502);
  const result = {
    provider: "gateway",
    nativeId: identifier(o.nativeId),
    category: o.category,
    title: clean(o.title, 240),
    totalMinor: o.totalMinor,
    currency: o.currency,
    baseMinor:
      Number.isSafeInteger(o.baseMinor) && o.baseMinor >= 0
        ? o.baseMinor
        : null,
    taxMinor:
      Number.isSafeInteger(o.taxMinor) && o.taxMinor >= 0 ? o.taxMinor : null,
    expiresAt: timestamp(o.expiresAt, true),
    liveMode: o.liveMode === true,
    refundable: typeof o.refundable === "boolean" ? o.refundable : null,
    changeable: typeof o.changeable === "boolean" ? o.changeable : null,
    policy: clean(o.policy, 12000),
    location: clean(o.location, 240),
    start: clean(o.start, 40),
    end: clean(o.end, 40),
    providerName: clean(o.providerName, 100),
    checkoutURL: safeURL(o.checkoutURL),
    lat: Number.isFinite(o.lat) && Math.abs(o.lat) <= 90 ? o.lat : null,
    lon: Number.isFinite(o.lon) && Math.abs(o.lon) <= 180 ? o.lon : null,
  };
  if (o.category === "flights") {
    result.slices = Array.isArray(o.slices)
      ? o.slices.slice(0, 6).map((s) => ({
          durationMinutes: flightDuration(s.duration),
          segments: Array.isArray(s.segments)
            ? s.segments.slice(0, 8).map(segment)
            : [],
        }))
      : [];
    result.stops =
      Number.isSafeInteger(o.stops) && o.stops >= 0 && o.stops < 8
        ? o.stops
        : 0;
    result.durationMinutes =
      Number.isFinite(o.durationMinutes) && o.durationMinutes > 0
        ? o.durationMinutes
        : null;
    result.airlines = Array.isArray(o.airlines)
      ? o.airlines
          .filter((v) => typeof v === "string")
          .slice(0, 12)
          .map((v) => clean(v, 100))
      : [];
    result.checkedBags =
      Number.isSafeInteger(o.checkedBags) && o.checkedBags >= 0
        ? o.checkedBags
        : null;
    result.selfTransfer = o.selfTransfer === true;
    result.departure = clean(o.departure, 40);
    result.arrival = clean(o.arrival, 40);
    result.emissionsKg =
      Number.isFinite(o.emissionsKg) && o.emissionsKg >= 0
        ? o.emissionsKg
        : null;
  }
  if (o.category === "stays") {
    const s = o.stay || {},
      r = s.review || {};
    result.stay = {
      roomName: clean(s.roomName, 160),
      beds: clean(s.beds, 240),
      propertyType: Object.hasOwn(STAY_TYPES, s.propertyType)
        ? s.propertyType
        : null,
      starRating:
        Number.isFinite(s.starRating) && s.starRating >= 1 && s.starRating <= 5
          ? s.starRating
          : null,
      maxOccupancy:
        Number.isInteger(s.maxOccupancy) &&
        s.maxOccupancy > 0 &&
        s.maxOccupancy <= 50
          ? s.maxOccupancy
          : null,
      breakfastIncluded:
        typeof s.breakfastIncluded === "boolean" ? s.breakfastIncluded : null,
      amenities: Array.isArray(s.amenities)
        ? [
            ...new Set(
              s.amenities
                .slice(0, 100)
                .filter(
                  (v) =>
                    typeof v === "string" && Object.hasOwn(STAY_AMENITIES, v),
                ),
            ),
          ].slice(0, 20)
        : [],
      accessibilityDetails: clean(s.accessibilityDetails, 2000),
      cancellationDeadline:
        o.refundable === true ? timestamp(s.cancellationDeadline) : null,
      checkIn:
        typeof s.checkIn === "string" &&
        /^([01]\d|2[0-3]):[0-5]\d$/.test(s.checkIn)
          ? s.checkIn
          : null,
      checkOut:
        typeof s.checkOut === "string" &&
        /^([01]\d|2[0-3]):[0-5]\d$/.test(s.checkOut)
          ? s.checkOut
          : null,
      review:
        Number.isFinite(r.score) &&
        r.score >= 0 &&
        r.score <= 10 &&
        Number.isSafeInteger(r.count) &&
        r.count > 0 &&
        clean(r.source, 160)
          ? {
              score: r.score,
              count: r.count,
              source: clean(r.source, 160),
              sourceURL: safeURL(r.sourceURL),
              checkedAt: timestamp(r.checkedAt),
            }
          : null,
    };
  }
  return result;
}
export function createProviders(env = process.env, fetcher = fetch) {
  const gateway = async (path, body, method = "POST") => {
    if (!env.TRAVEL_PROVIDER_ORIGIN || !env.TRAVEL_PROVIDER_KEY)
      throw fail("Connect a reservation provider for this category.", 503);
    return (
      await requestJSON(origin(env.TRAVEL_PROVIDER_ORIGIN) + "/v1/" + path, {
        method,
        body,
        headers: { authorization: "Bearer " + env.TRAVEL_PROVIDER_KEY },
        fetcher,
      })
    ).data;
  };
  const duffel = async (path, body, method = "GET") => {
    if (!env.DUFFEL_ACCESS_TOKEN)
      throw fail("Connect Duffel flight inventory.", 503);
    return requestJSON(
      origin(env.DUFFEL_ORIGIN || "https://api.duffel.com") + path,
      {
        method,
        body: body ? { data: body } : undefined,
        headers: {
          authorization: "Bearer " + env.DUFFEL_ACCESS_TOKEN,
          "Duffel-Version": "v2",
        },
        fetcher,
      },
    );
  };
  const caps = () => ({
    flights: !!env.DUFFEL_ACCESS_TOKEN || !!env.TRAVEL_PROVIDER_KEY,
    stays: !!env.TRAVEL_PROVIDER_KEY,
    otherReservations: !!env.TRAVEL_PROVIDER_KEY,
    bpay: !!(
      env.BOOKING_BPAY_ORIGIN &&
      env.BOOKING_BPAY_KEY &&
      env.BOOKING_ENCRYPTION_KEY
    ),
    liveEnabled: env.BOOKING_LIVE_ENABLED === "true",
    modifications: !!env.TRAVEL_PROVIDER_KEY,
    operations: !!env.TRAVEL_OPERATIONS_ORIGIN,
    fx: !!env.TRAVEL_FX_ORIGIN,
    chat: !!env.TRAVEL_BCHAT_ORIGIN,
    support: !!env.TRAVEL_SUPPORT_ORIGIN,
    sources: [
      ...(env.DUFFEL_ACCESS_TOKEN ? ["Duffel"] : []),
      ...(env.TRAVEL_PROVIDER_KEY ? ["Configured reservation provider"] : []),
    ],
  });
  return {
    caps,
    gateway,
    duffel,
    async search(query) {
      const groups = [];
      let failures = 0;
      if (query.category === "flights" && env.DUFFEL_ACCESS_TOKEN)
        try {
          const r = await duffel(
            "/air/offer_requests?return_offers=true",
            {
              slices: query.slices.map((s) => ({
                origin: s.origin,
                destination: s.destination,
                departure_date: s.date,
              })),
              passengers: [
                ...Array.from({ length: query.adults }, () => ({
                  type: "adult",
                })),
                ...query.childAges.map((age) => ({ age })),
              ],
              cabin_class: query.cabin,
            },
            "POST",
          );
          groups.push(
            ...(r.data.data?.offers || []).slice(0, 100).map(duffelOffer),
          );
        } catch (e) {
          failures++;
          if (!env.TRAVEL_PROVIDER_KEY) throw e;
        }
      if (env.TRAVEL_PROVIDER_KEY)
        try {
          const r = await gateway("search", query);
          if (!Array.isArray(r.offers))
            throw fail("Invalid inventory result.", 502);
          groups.push(...r.offers.slice(0, 100).map(gatewayOffer));
        } catch (e) {
          failures++;
          if (!groups.length) throw e;
        }
      if (
        (!groups.length && !caps().flights && query.category === "flights") ||
        (!groups.length &&
          !env.TRAVEL_PROVIDER_KEY &&
          query.category !== "flights")
      )
        throw fail("No inventory provider is connected for this search.", 503);
      return {
        offers: groups,
        partial: failures > 0,
        retrievedAt: new Date().toISOString(),
      };
    },
    async quote(offer) {
      if (offer.provider === "duffel") {
        const r = await duffel("/air/offers/" + identifier(offer.nativeId));
        const fresh = duffelOffer(r.data.data);
        if (fresh.passengerIds.length !== offer.passengerIds.length)
          throw fail(
            "The supplier changed traveler requirements. Search again.",
            409,
          );
        return fresh;
      }
      return gatewayOffer(
        (await gateway("quote", { offerId: offer.nativeId })).offer,
      );
    },
    async book(quote, travelers, contact, reference) {
      if (quote.provider === "gateway")
        return normalizedReservation(
          await gateway("reservations", {
            offerId: quote.nativeId,
            travelers,
            contact,
            clientReference: reference,
            services: (quote.services || []).map((s) => ({
              id: s.id,
              quantity: s.quantity,
            })),
          }),
        );
      const payments = [
        {
          type: "balance",
          amount: (
            quote.totalMinor /
            10 **
              new Intl.NumberFormat("en", {
                style: "currency",
                currency: quote.currency,
              }).resolvedOptions().maximumFractionDigits
          ).toFixed(
            new Intl.NumberFormat("en", {
              style: "currency",
              currency: quote.currency,
            }).resolvedOptions().maximumFractionDigits,
          ),
          currency: quote.currency,
        },
      ];
      const r = await duffel(
        "/air/orders",
        {
          type: "instant",
          selected_offers: [quote.nativeId],
          passengers: travelers.map((p, i) => ({
            id: quote.passengerIds[i],
            given_name: p.givenName,
            family_name: p.familyName,
            born_on: p.bornOn,
            gender: p.gender,
            title: p.title,
            email: contact.email,
            phone_number: contact.phone,
          })),
          payments,
          ...(quote.services?.length
            ? {
                services: quote.services.map((s) => ({
                  id: s.id,
                  quantity: s.quantity,
                })),
              }
            : {}),
          metadata: { bazaara_reservation: reference },
        },
        "POST",
      );
      if (r.status === 202) return { pending: true };
      return order(r.data.data);
    },
    async read(booking) {
      if (booking.offer.provider === "duffel") {
        const r = await duffel("/air/orders/" + identifier(booking.supplierId));
        return order(r.data.data);
      }
      return normalizedReservation(
        await gateway(
          "reservations/" + identifier(booking.supplierId),
          undefined,
          "GET",
        ),
      );
    },
    async cancelQuote(booking) {
      if (booking.offer.provider === "gateway")
        return gateway("cancellations/quote", {
          reservationId: booking.supplierId,
        });
      const { data: r } = await duffel(
        "/air/order_cancellations",
        { order_id: identifier(booking.supplierId) },
        "POST",
      );
      const q = r.data;
      return {
        id: identifier(q.id),
        expiresAt:
          timestamp(q.expires_at) ||
          new Date(Date.now() + 300000).toISOString(),
        refundMinor:
          q.refund_amount !== null
            ? moneyMinor(q.refund_amount, q.refund_currency)
            : null,
        currency: q.refund_currency,
        refundTo: clean(q.refund_to, 80),
      };
    },
    async cancel(booking, quote) {
      if (booking.offer.provider === "gateway")
        return gateway("cancellations/confirm", {
          id: quote.id,
          reservationId: booking.supplierId,
        });
      const r = await duffel(
        "/air/order_cancellations/" + identifier(quote.id) + "/actions/confirm",
        {},
        "POST",
      );
      return { cancelled: !!r.data.data?.confirmed_at };
    },
    async seats(offer) {
      if (offer.provider === "duffel") {
        const [details, maps] = await Promise.all([
          duffel(
            "/air/offers/" +
              identifier(offer.nativeId) +
              "?return_available_services=true",
          ),
          duffel("/air/seat_maps?offer_id=" + identifier(offer.nativeId)),
        ]);
        return duffelAncillaries(offer, details.data.data, maps.data.data);
      }
      return validateAncillaries(
        offer,
        await gateway("seats", { offerId: offer.nativeId }),
      );
    },
    async operations(kind, input) {
      if (!env.TRAVEL_OPERATIONS_ORIGIN)
        throw fail("Connect a verified travel operations provider.", 503);
      if (!["flight-status", "airport-guide", "requirements"].includes(kind))
        throw fail("Unknown travel operation.");
      const r = await requestJSON(
        origin(env.TRAVEL_OPERATIONS_ORIGIN) + "/v1/" + kind,
        {
          method: "POST",
          body: input,
          headers: {
            authorization: "Bearer " + (env.TRAVEL_OPERATIONS_KEY || ""),
          },
          fetcher,
        },
      );
      return operationalInfo(r.data);
    },
  };
}
function order(o) {
  if (
    !o ||
    typeof o.booking_reference !== "string" ||
    !o.booking_reference.trim()
  )
    return {
      pending: true,
      supplierId: typeof o?.id === "string" ? o.id : null,
    };
  return {
    confirmed: true,
    cancelled: typeof o.cancelled_at === "string",
    supplierId: identifier(o.id),
    reference: clean(o.booking_reference, 100),
    liveMode: o.live_mode === true,
    documents: (o.documents || []).slice(0, 20).map((d) => ({
      type: clean(d.type, 80),
      reference: clean(d.unique_identifier, 160),
      url: safeURL(d.url),
    })),
    conditions: o.conditions || {},
    itinerary: (o.slices || [])
      .slice(0, 6)
      .map((s) => ({ segments: (s.segments || []).slice(0, 8).map(segment) })),
  };
}

function normalizedReservation(r) {
  if (!r || typeof r !== "object")
    throw fail("Invalid supplier reservation result.", 502);
  return {
    confirmed: r.confirmed === true,
    pending: r.pending === true,
    supplierId: r.supplierId ? identifier(r.supplierId) : null,
    reference: clean(r.reference, 100),
    liveMode: r.liveMode === true,
    checkinURL: safeURL(r.checkinURL),
    documents: (Array.isArray(r.documents) ? r.documents : [])
      .slice(0, 20)
      .map((d) => ({
        type: clean(d.type, 80),
        reference: clean(d.reference, 160),
        url: safeURL(d.url),
        qrURL: safeURL(d.qrURL),
      })),
  };
}

export function operationalInfo(value) {
  if (
    !value ||
    !Number.isFinite(Date.parse(value.updatedAt)) ||
    Math.abs(Date.parse(value.updatedAt) - Date.now()) > 7 * 86400000 ||
    !clean(value.source, 160)
  )
    throw fail(
      "The operations provider must identify a recent verified source.",
      502,
    );
  return {
    source: clean(value.source, 160),
    sourceURL: safeURL(value.sourceURL),
    updatedAt: new Date(value.updatedAt).toISOString(),
    summary: clean(value.summary, 4000),
    items: (Array.isArray(value.items) ? value.items : [])
      .slice(0, 40)
      .map((item) => ({
        title: clean(item.title, 200),
        detail: clean(item.detail, 4000),
        url: safeURL(item.url),
      })),
  };
}
