import { randomUUID, createHash, randomBytes } from "node:crypto";
import {
  fail,
  clean,
  isoDate,
} from "../../../../packages/travel-ui/src/model.mjs";
export class TravelStore {
  constructor(db) {
    this.db = db;
    db.exec(
      `CREATE TABLE IF NOT EXISTS travel_offers(id TEXT PRIMARY KEY,owner TEXT NOT NULL,data TEXT NOT NULL,query TEXT NOT NULL,at INTEGER NOT NULL);CREATE TABLE IF NOT EXISTS travel_quotes(id TEXT PRIMARY KEY,owner TEXT NOT NULL,data TEXT NOT NULL,query TEXT NOT NULL,expires INTEGER NOT NULL);CREATE TABLE IF NOT EXISTS travel_reservations(id TEXT PRIMARY KEY,owner TEXT NOT NULL,idempotency TEXT NOT NULL,state TEXT NOT NULL,data TEXT NOT NULL,private TEXT,updated INTEGER NOT NULL,UNIQUE(owner,idempotency));CREATE TABLE IF NOT EXISTS travel_events(id TEXT PRIMARY KEY,owner TEXT NOT NULL,type TEXT NOT NULL,data TEXT NOT NULL,at INTEGER NOT NULL,delivered INTEGER NOT NULL DEFAULT 0,attempts INTEGER NOT NULL DEFAULT 0,next INTEGER NOT NULL DEFAULT 0);CREATE TABLE IF NOT EXISTS travel_watches(id TEXT PRIMARY KEY,owner TEXT NOT NULL,data TEXT NOT NULL,at INTEGER NOT NULL);CREATE TABLE IF NOT EXISTS travel_reviews(booking TEXT PRIMARY KEY,owner TEXT NOT NULL,data TEXT NOT NULL);CREATE TABLE IF NOT EXISTS travel_support(id TEXT PRIMARY KEY,owner TEXT NOT NULL,data TEXT NOT NULL);CREATE TABLE IF NOT EXISTS travel_groups(id TEXT PRIMARY KEY,owner TEXT NOT NULL,data TEXT NOT NULL);CREATE TABLE IF NOT EXISTS travel_members(groupid TEXT NOT NULL,owner TEXT NOT NULL,permission TEXT NOT NULL,PRIMARY KEY(groupid,owner));CREATE TABLE IF NOT EXISTS travel_status_poll(id TEXT PRIMARY KEY,at INTEGER NOT NULL);CREATE TABLE IF NOT EXISTS travel_invites(token TEXT PRIMARY KEY,groupid TEXT NOT NULL,permission TEXT NOT NULL,expires INTEGER NOT NULL);`,
    );
  }
  transaction(fn) {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const r = fn();
      this.db.exec("COMMIT");
      return r;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }
  saveOffers(owner, offers, query, now = Date.now()) {
    this.db.prepare("DELETE FROM travel_offers WHERE at<?").run(now - 3600000);
    this.db
      .prepare("DELETE FROM travel_quotes WHERE expires<?")
      .run(now - 86400000);
    return offers.slice(0, 100).map((o) => {
      const id = "offer_" + randomUUID();
      this.db
        .prepare("INSERT INTO travel_offers VALUES(?,?,?,?,?)")
        .run(id, owner, JSON.stringify(o), JSON.stringify(query), now);
      return { id, ...o };
    });
  }
  offer(owner, id) {
    const row = this.db
      .prepare("SELECT data,query,at FROM travel_offers WHERE id=? AND owner=?")
      .get(id, owner);
    if (!row || row.at < Date.now() - 3600000)
      throw fail("This offer expired. Search again.", 404);
    return { offer: JSON.parse(row.data), query: JSON.parse(row.query) };
  }
  quote(owner, offer, query) {
    const id = "quote_" + randomUUID(),
      expires = Math.min(Date.parse(offer.expiresAt), Date.now() + 15 * 60000);
    if (!Number.isFinite(expires) || expires <= Date.now())
      throw fail("The supplier offer expired. Search again.", 409);
    this.db
      .prepare("INSERT INTO travel_quotes VALUES(?,?,?,?,?)")
      .run(id, owner, JSON.stringify(offer), JSON.stringify(query), expires);
    return { id, offer, query, expires };
  }
  readQuote(owner, id) {
    const r = this.db
      .prepare("SELECT * FROM travel_quotes WHERE owner=? AND id=?")
      .get(owner, id);
    if (!r || r.expires <= Date.now())
      throw fail("The reviewed quote expired. Request another quote.", 409);
    return {
      id: r.id,
      offer: JSON.parse(r.data),
      query: JSON.parse(r.query),
      expires: r.expires,
    };
  }
  reservations(owner) {
    return this.db
      .prepare(
        "SELECT * FROM travel_reservations WHERE owner=? ORDER BY updated DESC LIMIT 500",
      )
      .all(owner)
      .map((r) => this.decode(r));
  }
  decode(row) {
    return row
      ? {
          ...JSON.parse(row.data),
          id: row.id,
          owner: row.owner,
          state: row.state,
          updated: row.updated,
          private: row.private,
        }
      : null;
  }
  read(owner, id) {
    const value = this.decode(
      this.db
        .prepare("SELECT * FROM travel_reservations WHERE owner=? AND id=?")
        .get(owner, id),
    );
    if (!value) throw fail("Reservation not found.", 404);
    return value;
  }
  byKey(owner, key) {
    return this.decode(
      this.db
        .prepare(
          "SELECT * FROM travel_reservations WHERE owner=? AND idempotency=?",
        )
        .get(owner, key),
    );
  }
  create(owner, key, quote, privateData, consent) {
    if (
      this.db
        .prepare(
          "SELECT id FROM travel_reservations WHERE owner=? AND json_extract(data,'$.quoteId')=?",
        )
        .get(owner, quote.id)
    )
      throw fail(
        "This quote already has a checkout. Open My Bookings before creating another.",
        409,
      );
    if (
      this.db
        .prepare("SELECT COUNT(*) n FROM travel_reservations WHERE owner=?")
        .get(owner).n >= 500
    )
      throw fail("The account reservation limit has been reached.", 409);
    const id = "reservation_" + randomUUID(),
      data = {
        id,
        owner,
        offer: quote.offer,
        query: quote.query,
        quoteId: quote.id,
        expires: quote.expires,
        consent,
        createdAt: Date.now(),
      };
    this.db
      .prepare("INSERT INTO travel_reservations VALUES(?,?,?,?,?,?,?)")
      .run(
        id,
        owner,
        key,
        "initializing",
        JSON.stringify(data),
        privateData,
        Date.now(),
      );
    return this.read(owner, id);
  }
  update(record, state, patch = {}) {
    const { private: secret, ...data } = { ...record, ...patch };
    this.db
      .prepare(
        "UPDATE travel_reservations SET state=?,data=?,updated=? WHERE id=? AND owner=?",
      )
      .run(state, JSON.stringify(data), Date.now(), record.id, record.owner);
    return this.read(record.owner, record.id);
  }
  claim(record, from, to) {
    return (
      this.db
        .prepare(
          "UPDATE travel_reservations SET state=?,updated=? WHERE id=? AND owner=? AND state=?",
        )
        .run(to, Date.now(), record.id, record.owner, from).changes > 0
    );
  }
  event(record, type, payload = {}) {
    const id =
      record.id +
      ":" +
      type +
      (payload.amendedAt
        ? ":" + payload.amendedAt
        : payload.signature
          ? ":" + payload.signature
          : "");
    this.db
      .prepare(
        "INSERT OR IGNORE INTO travel_events(id,owner,type,data,at) VALUES(?,?,?,?,?)",
      )
      .run(
        id,
        record.owner,
        type,
        JSON.stringify({
          reservationId: record.id,
          title: record.offer.title,
          reference: record.reference || null,
          ...payload,
          notify: record.consent?.notifications === true,
        }),
        Date.now(),
      );
  }
  events(owner) {
    return this.db
      .prepare(
        "SELECT id,type,data,at FROM travel_events WHERE owner=? ORDER BY at DESC LIMIT 100",
      )
      .all(owner)
      .map((r) => ({ ...r, data: JSON.parse(r.data) }));
  }
  watch(owner, query) {
    const id = "watch_" + randomUUID();
    if (
      this.db
        .prepare("SELECT COUNT(*) n FROM travel_watches WHERE owner=?")
        .get(owner).n >= 30
    )
      throw fail("Save up to 30 fare watches.", 409);
    const value = {
      query,
      enabled: true,
      history: [],
      lastChecked: null,
      lastError: null,
    };
    this.db
      .prepare("INSERT INTO travel_watches VALUES(?,?,?,?)")
      .run(id, owner, JSON.stringify(value), 0);
    return { id, ...value };
  }
  watches(owner) {
    return this.db
      .prepare("SELECT id,data FROM travel_watches WHERE owner=?")
      .all(owner)
      .map((r) => ({ id: r.id, ...JSON.parse(r.data) }));
  }
  removeWatch(owner, id) {
    this.db
      .prepare("DELETE FROM travel_watches WHERE owner=? AND id=?")
      .run(owner, id);
    return { removed: true };
  }
  review(owner, id, rating, text, photoURL) {
    const booking = this.read(owner, id),
      date = booking.offer.arrival || booking.query.end || booking.query.start;
    if (
      booking.state !== "confirmed" ||
      !date ||
      date.slice(0, 10) >= new Date().toISOString().slice(0, 10)
    )
      throw fail(
        "Reviews open after a supplier-confirmed trip or service has ended.",
        409,
      );
    if (
      !Number.isInteger(rating) ||
      rating < 1 ||
      rating > 5 ||
      !clean(text, 4000)
    )
      throw fail("Enter a rating and review.");
    if (
      this.db
        .prepare("SELECT booking FROM travel_reviews WHERE booking=?")
        .get(id)
    )
      throw fail("This reservation already has a verified review.", 409);
    const data = {
      rating,
      text: clean(text, 4000),
      photoURL,
      verifiedReservation: true,
      title: booking.offer.title,
      at: Date.now(),
    };
    this.db
      .prepare("INSERT INTO travel_reviews VALUES(?,?,?)")
      .run(id, owner, JSON.stringify(data));
    return data;
  }
  support(owner, reservationId, message) {
    if (reservationId) this.read(owner, reservationId);
    if (!clean(message, 4000)) throw fail("Describe the issue.");
    if (
      this.db
        .prepare("SELECT COUNT(*) n FROM travel_support WHERE owner=?")
        .get(owner).n >= 200
    )
      throw fail("The support case limit has been reached.", 409);
    const id = "case_" + randomUUID(),
      data = {
        reservationId: reservationId || null,
        message: clean(message, 4000),
        status: "open",
        at: Date.now(),
      };
    this.db
      .prepare("INSERT INTO travel_support VALUES(?,?,?)")
      .run(id, owner, JSON.stringify(data));
    return { id, ...data };
  }
  cases(owner) {
    return this.db
      .prepare("SELECT id,data FROM travel_support WHERE owner=?")
      .all(owner)
      .map((r) => ({ id: r.id, ...JSON.parse(r.data) }));
  }
  group(owner, title) {
    if (this.groups(owner).length >= 50)
      throw fail("The account trip limit has been reached.", 409);
    if (!clean(title, 120)) throw fail("Name your group trip.");
    const id = "trip_" + randomUUID();
    this.db
      .prepare("INSERT INTO travel_groups VALUES(?,?,?)")
      .run(
        id,
        owner,
        JSON.stringify({ title: clean(title, 120), plans: [], revision: 1 }),
      );
    this.db
      .prepare("INSERT INTO travel_members VALUES(?,?,?)")
      .run(id, owner, "owner");
    return this.groups(owner).find((g) => g.id === id);
  }
  groups(owner) {
    return this.db
      .prepare(
        "SELECT g.id,g.owner,g.data,m.permission FROM travel_groups g JOIN travel_members m ON m.groupid=g.id WHERE m.owner=?",
      )
      .all(owner)
      .map((r) => ({
        id: r.id,
        owner: r.owner,
        permission: r.permission,
        ...JSON.parse(r.data),
      }));
  }
  invite(owner, id, permission) {
    this.db
      .prepare("DELETE FROM travel_invites WHERE expires<?")
      .run(Date.now());
    if (
      this.db
        .prepare("SELECT COUNT(*) n FROM travel_invites WHERE groupid=?")
        .get(id).n >= 20
    )
      throw fail("This trip has twenty active invitations.", 409);
    if (
      !this.groups(owner).some(
        (g) => g.id === id && g.permission === "owner",
      ) ||
      !["view", "edit"].includes(permission)
    )
      throw fail("Only the trip owner can create invitations.", 403);
    const token = randomBytes(24).toString("base64url"),
      hash = createHash("sha256").update(token).digest("hex");
    this.db
      .prepare("INSERT INTO travel_invites VALUES(?,?,?,?)")
      .run(hash, id, permission, Date.now() + 86400000);
    return { token, expiresAt: new Date(Date.now() + 86400000).toISOString() };
  }
  join(owner, token) {
    if (typeof token !== "string" || token.length !== 32)
      throw fail("Invalid trip invitation.");
    return this.transaction(() => {
      const hash = createHash("sha256").update(token).digest("hex"),
        r = this.db
          .prepare("SELECT * FROM travel_invites WHERE token=?")
          .get(hash);
      if (!r || r.expires < Date.now())
        throw fail("The invitation is invalid or expired.", 404);
      if (
        this.db
          .prepare("SELECT COUNT(*) n FROM travel_members WHERE groupid=?")
          .get(r.groupid).n >= 100
      )
        throw fail("This trip has reached its member limit.", 409);
      const existing = this.db
        .prepare(
          "SELECT permission FROM travel_members WHERE groupid=? AND owner=?",
        )
        .get(r.groupid, owner);
      if (!existing)
        this.db
          .prepare("INSERT INTO travel_members VALUES(?,?,?)")
          .run(r.groupid, owner, r.permission);
      this.db.prepare("DELETE FROM travel_invites WHERE token=?").run(hash);
      return { joined: true, tripId: r.groupid };
    });
  }
  plan(owner, id, revision, plans) {
    const trip = this.groups(owner).find((t) => t.id === id);
    if (!trip || trip.permission === "view")
      throw fail("Editing this trip is not permitted.", 403);
    if (!Number.isSafeInteger(revision) || revision !== trip.revision)
      throw fail(
        "Another traveler changed the trip. Reload before saving.",
        409,
      );
    if (
      !Array.isArray(plans) ||
      plans.length > 200 ||
      plans.some(
        (p) =>
          !p ||
          typeof p.title !== "string" ||
          p.title.length > 200 ||
          typeof p.date !== "string" ||
          !isoDate(p.date) ||
          typeof p.notes !== "string" ||
          p.notes.length > 4000 ||
          p.address!==undefined&&(typeof p.address!=='string'||p.address.length>240) ||
          (p.lat!==undefined||p.lon!==undefined)&&(!Number.isFinite(p.lat)||Math.abs(p.lat)>90||!Number.isFinite(p.lon)||Math.abs(p.lon)>180),
      )
    )
      throw fail("Invalid itinerary plans.");
    const safePlans=plans.map(p=>({title:p.title,date:p.date,notes:p.notes,...(p.address!==undefined?{address:p.address}:{}),...(p.lat!==undefined?{lat:p.lat,lon:p.lon}:{})}));
    const data = { title: trip.title, plans:safePlans, revision: revision + 1 };
    if (
      !this.db
        .prepare(
          "UPDATE travel_groups SET data=? WHERE id=? AND json_extract(data,'$.revision')=?",
        )
        .run(JSON.stringify(data), id, revision).changes
    )
      throw fail(
        "Another traveler changed the trip. Reload before saving.",
        409,
      );
    return { id, ...data };
  }
}
export function publicOffer(o) {
  const { nativeId, passengerIds, ...value } = o;
  return value;
}
export function publicReservation(record) {
  const { private: secret, owner, offer, ...value } = record;
  return { ...value, offer: publicOffer(offer) };
}
