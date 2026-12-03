import { fail } from "./store.mjs";
import { fetchService } from "../../../packages/internet-ui/src/service-fetch.mjs";
import { journeyPoints } from "../../../packages/internet-ui/src/weather-handoff.mjs";

export const AUTO_SCOPES = ["trips.read", "weather.route", "trips.offline"];
const clean = (value, max = 240) =>
  typeof value === "string"
    ? value.replace(/[\x00-\x1f]/g, "").slice(0, max)
    : "";
const point = (value) =>
  Number.isFinite(value?.lat) &&
  Math.abs(value.lat) <= 90 &&
  Number.isFinite(value?.lon) &&
  Math.abs(value.lon) <= 180
    ? { lat: value.lat, lon: value.lon }
    : {};
function origin(value) {
  const u = new URL(value);
  if (
    u.username ||
    u.password ||
    u.pathname !== "/" ||
    u.search ||
    u.hash ||
    (u.protocol !== "https:" &&
      !(
        u.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)
      ))
  )
    throw fail("Invalid ecosystem service configuration.", 503);
  return u.origin;
}
async function json(response, max = 1000000) {
  let size = 0;
  const chunks = [];
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > max)
      throw fail("The connected service response is too large.", 502);
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString());
  } catch {
    throw fail("The connected service returned invalid data.", 502);
  }
}

/** The Auto projection deliberately omits travelers, payments, documents and member identities. */
export function autoTrips(raw, now = Date.now()) {
  if (!raw || !Array.isArray(raw.reservations) || !Array.isArray(raw.groups))
    throw fail("The trip service returned invalid data.", 502);
  const reservations = raw.reservations
    .filter((r) => r?.state === "confirmed" && r.offer?.liveMode === true)
    .slice(0, 100)
    .map((r) => {
      const o = r.offer,
        segments = (o.slices || []).flatMap((s) => s.segments || []),
        first = segments[0],
        last = segments.at(-1);
      return {
        id: clean(r.id, 100),
        title: clean(o.title),
        category: clean(o.category, 30),
        state: "confirmed",
        reference: clean(r.reference, 100),
        location: clean(o.location),
        ...point(o),
        start: clean(o.start || o.departure || first?.departure, 40),
        end: clean(o.end || o.arrival || last?.arrival, 40),
        checkIn: clean(o.stay?.checkIn, 80),
        checkOut: clean(o.stay?.checkOut, 80),
        ...(first
          ? { airport: clean(first.from, 8), arrivalAirport: clean(last.to, 8) }
          : {}),
        provider: clean(o.provider, 60),
      };
    })
    .filter((r) => r.id && r.title);
  const trips = raw.groups
    .slice(0, 100)
    .filter((g) => g && ["owner", "edit", "view"].includes(g.permission))
    .map((g) => ({
      id: clean(g.id, 100),
      title: clean(g.title, 200),
      permission: g.permission,
      revision: Number.isSafeInteger(g.revision) ? g.revision : 0,
      stops: (Array.isArray(g.plans) ? g.plans : [])
        .slice(0, 200)
        .map((p) => ({
          title: clean(p?.title, 200),
          date: clean(p?.date, 10),
          address: clean(p?.address),
          ...point(p),
        }))
        .filter((p) => p.title),
    }));
  return {
    reservations,
    trips,
    checkedAt: new Date(now).toISOString(),
    cached: false,
    source: "Booking / shared Travel service",
  };
}
export function createEcosystem({ store, env, fetcher, clock = Date.now }) {
  store.db
    .exec(`CREATE TABLE IF NOT EXISTS ecosystem_permissions(owner TEXT PRIMARY KEY, revision INTEGER NOT NULL, scopes TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS ecosystem_snapshots(owner TEXT NOT NULL, service TEXT NOT NULL, at INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(owner,service));`);
  function permissions(owner) {
    const r = store.db
      .prepare(
        "SELECT revision,scopes FROM ecosystem_permissions WHERE owner=?",
      )
      .get(owner);
    return r
      ? { revision: r.revision, scopes: JSON.parse(r.scopes) }
      : { revision: 0, scopes: [] };
  }
  function allow(owner, scope) {
    if (!permissions(owner).scopes.includes(scope))
      throw fail(
        "Allow " + scope + " in Auto Connections before using this service.",
        403,
      );
  }
  function update(owner, input) {
    if (
      !input ||
      !Number.isSafeInteger(input.revision) ||
      !Array.isArray(input.scopes) ||
      input.scopes.length > AUTO_SCOPES.length ||
      new Set(input.scopes).size !== input.scopes.length ||
      input.scopes.some((s) => !AUTO_SCOPES.includes(s)) ||
      (input.scopes.includes("trips.offline") &&
        !input.scopes.includes("trips.read"))
    )
      throw fail("Choose valid Auto service permissions.");
    return store.transaction(() => {
      const old = permissions(owner);
      if (old.revision !== input.revision)
        throw fail(
          "Connection permissions changed on another device. Reload before saving.",
          409,
        );
      const revision = old.revision + 1;
      store.db
        .prepare(
          "INSERT INTO ecosystem_permissions VALUES(?,?,?) ON CONFLICT(owner) DO UPDATE SET revision=excluded.revision,scopes=excluded.scopes",
        )
        .run(owner, revision, JSON.stringify(input.scopes));
      if (!input.scopes.includes("trips.read"))
        store.db
          .prepare(
            "DELETE FROM ecosystem_snapshots WHERE owner=? AND service='trips'",
          )
          .run(owner);
      return { revision, scopes: input.scopes };
    });
  }
  async function trips(owner, cookie) {
    allow(owner, "trips.read");
    const target = origin(env.BOOKING_API_ORIGIN || "http://127.0.0.1:4072");
    let response;
    try {
      response = await fetchService(target, "/v1/travel/itinerary", {
        headers: {
          cookie,
          "x-booking-account": owner,
          accept: "application/json",
        },
        redirect: "error",
        signal: AbortSignal.timeout(8000),
      }, fetcher);
    } catch {
      return cachedTrips(owner);
    }
    if (response.status === 401 || response.status === 403) {
      store.db
        .prepare(
          "DELETE FROM ecosystem_snapshots WHERE owner=? AND service='trips'",
        )
        .run(owner);
      throw fail(
        "The trip service could not authorize this account. Reconnect BazID.",
        response.status,
      );
    }
    if (!response.ok) return cachedTrips(owner);
    const data = autoTrips(await json(response), clock());
    allow(owner, "trips.read");
    store.db
      .prepare(
        "INSERT INTO ecosystem_snapshots VALUES(?,'trips',?,?) ON CONFLICT(owner,service) DO UPDATE SET at=excluded.at,data=excluded.data",
      )
      .run(owner, clock(), JSON.stringify(data));
    return data;
  }
  function cachedTrips(owner) {
    allow(owner, "trips.read");
    const r = store.db
      .prepare(
        "SELECT * FROM ecosystem_snapshots WHERE owner=? AND service='trips'",
      )
      .get(owner);
    if (!r || clock() - r.at > 24 * 3600000)
      throw fail(
        "Booking / Travel is unavailable. Open Connections to retry.",
        503,
      );
    return {
      ...JSON.parse(r.data),
      cached: true,
      notice:
        "Previously checked details. Reconnect Booking to verify current confirmation and changes.",
    };
  }
  async function weather(owner, input) {
    allow(owner, "weather.route");
    let points;
    try {
      points = journeyPoints(input?.points);
    } catch (e) {
      throw fail(e.message);
    }
    const target = origin(env.WEATHER_APP_ORIGIN || "http://localhost:3079");
    const publicOrigin = new URL(target);
    if (publicOrigin.protocol === "http:") publicOrigin.hostname = "localhost";
    const requestOrigin = origin(env.WEATHER_REQUEST_ORIGIN || publicOrigin.origin);
    let response;
    try {
      response = await fetchService(target, "/api/journey", {
        method: "POST",
        headers: { "content-type": "application/json", origin: requestOrigin },
        body: JSON.stringify({ points }),
        redirect: "error",
        signal: AbortSignal.timeout(25000),
      }, fetcher);
    } catch {
      throw fail(
        "Weather is unavailable. No forecast has been estimated by Auto.",
        503,
      );
    }
    if (!response.ok)
      throw fail("Weather could not provide these route checkpoints.", 502);
    const raw = await json(response, 80000);
    allow(owner, "weather.route");
    if (!Array.isArray(raw.points) || raw.points.length !== points.length)
      throw fail("Weather returned invalid checkpoints.", 502);
    return {
      points: raw.points.map((p, i) => {
        const expected = points[i];
        if (
          p.lat !== expected.lat ||
          p.lon !== expected.lon ||
          p.at !== expected.at
        )
          throw fail("Weather returned mismatched checkpoints.", 502);
        const numeric = (v, min, max) =>
          Number.isFinite(v) && v >= min && v <= max ? v : null;
        return {
          ...expected,
          available: p.available === true,
          temperature: numeric(p.temperature, -100, 70),
          rainChance: numeric(p.rainChance, 0, 100),
          wind: numeric(p.wind, 0, 500),
          humidity: numeric(p.humidity, 0, 100),
          visibility: numeric(p.visibility, 0, 1000000),
          code: numeric(p.code, 0, 99),
          source: clean(p.source, 160),
          retrievedAt: clean(p.retrievedAt, 40),
          error: p.available === true ? "" : clean(p.error, 200),
          warningsStatus: [
            "available",
            "not-configured",
            "unavailable",
          ].includes(p.warningsStatus)
            ? p.warningsStatus
            : "unavailable",
          alerts: (Array.isArray(p.alerts) ? p.alerts : [])
            .slice(0, 10)
            .filter(
              (a) =>
                typeof a.source === "string" &&
                Number.isFinite(a.start) &&
                Number.isFinite(a.end) &&
                a.start <= Date.parse(expected.at) &&
                a.end >= Date.parse(expected.at),
            )
            .map((a) => ({
              title: clean(a.title, 180),
              source: clean(a.source, 200),
              start: a.start,
              end: a.end,
            })),
        };
      }),
      notice: clean(raw.notice, 500),
    };
  }
  return { permissions, update, trips, weather };
}
