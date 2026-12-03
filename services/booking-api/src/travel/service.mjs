import { selectAncillaries } from "./ancillaries.mjs";
import { createHash, randomUUID } from "node:crypto";
import {
  searchInput,
  validateTravelers,
  calendarShift,
  fail,
  clean,
  safeURL,
  CURRENCIES,
} from "../../../../packages/travel-ui/src/model.mjs";
import {
  createProviders,
  requestJSON,
  origin,
  gatewayOffer,
} from "./providers.mjs";
import { TravelStore, publicOffer, publicReservation } from "./store.mjs";
import { bpayAdapter, protect, unprotect } from "./bpay.mjs";
export const TRAVEL_ROUTES = {
  capabilities: ["GET"],
  search: ["POST"],
  flexible: ["POST"],
  quote: ["POST"],
  "payment-readiness": ["POST"],
  checkout: ["POST"],
  reconcile: ["POST"],
  bookings: ["GET"],
  itinerary: ["GET"],
  "cancel-quote": ["POST"],
  "cancel-confirm": ["POST"],
  "change-quote": ["POST"],
  "change-confirm": ["POST"],
  seats: ["POST"],
  operations: ["POST"],
  fx: ["POST"],
  watches: ["GET", "POST", "DELETE"],
  "watch-check": ["POST"],
  events: ["GET"],
  reviews: ["POST"],
  support: ["GET", "POST"],
  groups: ["GET", "POST"],
  invite: ["POST"],
  join: ["POST"],
  plans: ["POST"],
};
export function createTravelService({
  db,
  env = process.env,
  fetcher = fetch,
  bookingStore,
  clock = Date.now,
}) {
  const store = new TravelStore(db),
    providers = createProviders(env, fetcher),
    pay = bpayAdapter(env, fetcher);
  let ticking = false;
  const capabilities = () => ({
    ...providers.caps(),
    bpay: pay.configured(),
    privateDataEncrypted: !!env.BOOKING_ENCRYPTION_KEY,
    version: "0.4.1",
    reservationCategories: [
      "flights",
      "stays",
      "cars",
      "experiences",
      "appointments",
      "restaurants",
      "events",
    ],
    liveOperationVerified: false,
  });
  async function search(owner, input) {
    const query = searchInput(input, clock()),
      result = await providers.search(query);
    const offers = store.saveOffers(owner, result.offers, query);
    return {
      ...result,
      offers: offers.map((o) => ({ id: o.id, ...publicOffer(o) })),
      query,
    };
  }
  async function quote(owner, id, selected = []) {
    const old = store.offer(owner, id),
      fresh = await providers.quote(old.offer);
    if (
      fresh.category !== old.offer.category ||
      fresh.provider !== old.offer.provider
    )
      throw fail("The provider changed the offer type.", 502);
    if (selected.length) {
      const catalog = await providers.seats(fresh),
        services = selectAncillaries(fresh, catalog.catalog, selected);
      fresh.baseTotalMinor = fresh.totalMinor;
      fresh.services = services;
      fresh.totalMinor += services.reduce(
        (n, s) => n + s.amountMinor * s.quantity,
        0,
      );
      if (!Number.isSafeInteger(fresh.totalMinor) || fresh.totalMinor > 1e14)
        throw fail("Ancillary total exceeds the supported range.");
    }
    const q = store.quote(owner, fresh, old.query);
    return {
      id: q.id,
      offer: publicOffer(q.offer),
      expires: q.expires,
      priceChanged:
        (fresh.baseTotalMinor ?? fresh.totalMinor) !== old.offer.totalMinor ||
        fresh.currency !== old.offer.currency,
      travelerCount:
        q.query.category === "flights"
          ? q.query.adults + q.query.childAges.length
          : q.query.guests,
      checkout: await pay.readiness(q.offer),
    };
  }
  async function checkout(owner, input) {
    if (
      typeof input.key !== "string" ||
      !/^[A-Za-z0-9_-]{8,160}$/.test(input.key)
    )
      throw fail("Use a unique checkout request key.");
    const previous = store.byKey(owner, input.key);
    if (previous) {
      if (previous.quoteId !== input.quoteId)
        throw fail("This checkout key belongs to another quote.", 409);
      return publicReservation(previous);
    }
    const q = store.readQuote(owner, input.quoteId);
    if (input.confirm !== true)
      throw fail(
        "Review the supplier total and fare policies before checkout.",
      );
    if (!pay.configured())
      throw fail(
        "BPay merchant checkout is not connected. No payment was collected.",
        503,
      );
    if (q.offer.liveMode && env.BOOKING_LIVE_ENABLED !== "true")
      throw fail(
        "Live sales are disabled. The operator must complete supplier and BPay onboarding.",
        503,
      );
    const readiness = await pay.readiness(q.offer);
    if (!readiness.ready) throw fail(readiness.message, 503);
    const concurrent = store.byKey(owner, input.key);
    if (concurrent) {
      if (concurrent.quoteId !== input.quoteId)
        throw fail("This checkout key belongs to another quote.", 409);
      return publicReservation(concurrent);
    }
    // The payment probe may outlast a nearly expired quote.
    store.readQuote(owner, input.quoteId);
    const count =
      q.query.category === "flights"
        ? q.query.adults + q.query.childAges.length
        : q.query.guests;
    let travelers;
    if (q.query.category === "flights")
      travelers = validateTravelers(input.travelers, count);
    else {
      if (
        !Array.isArray(input.travelers) ||
        input.travelers.length !== count ||
        input.travelers.some(
          (p) => !clean(p?.givenName, 80) || !clean(p?.familyName, 80),
        )
      )
        throw fail("Enter each guest’s legal name.");
      travelers = input.travelers.map((p) => ({
        givenName: clean(p.givenName, 80),
        familyName: clean(p.familyName, 80),
      }));
    }
    const email = clean(input.contact?.email, 320),
      phone = clean(input.contact?.phone, 30);
    if (!/^\S+@\S+\.\S+$/.test(email) || !/^\+[1-9]\d{6,14}$/.test(phone))
      throw fail("Enter a contact email and international phone number.");
    const privateData = protect(
        { travelers, contact: { email, phone } },
        owner,
        env,
      ),
      record = store.create(owner, input.key, q, privateData, {
        termsAt: clock(),
        notifications: input.notifications === true,
      });
    try {
      const payment = await pay.initialize(
        record,
        email,
        "checkout-" + record.id,
      );
      return publicReservation(
        store.update(record, "payment_pending", { payment }),
      );
    } catch (e) {
      store.update(record, "checkout_attention", {
        error:
          "Checkout could not be finalized. The same request will not initialize another payment.",
      });
      throw e;
    }
  }
  async function reconcile(owner, id) {
    let record = store.read(owner, id);
    if (record.state === "confirmed") {
      const latest = await providers.read(record);
      if (latest.confirmed && latest.reference) {
        const signature = createHash("sha256")
            .update(JSON.stringify(latest))
            .digest("hex")
            .slice(0, 20),
          previous = record.supplierSignature;
        record = store.update(
          record,
          latest.cancelled ? "cancelled" : "confirmed",
          { ...latest, supplierSignature: signature },
        );
        if (previous && previous !== signature)
          store.event(record, "reservation.updated", { signature });
      }
      return publicReservation(record);
    }
    if (record.state === "refund_pending") {
      const verified = await pay.verifyRefund(record);
      record = store.update(
        record,
        verified.status === "succeeded"
          ? "refunded"
          : verified.status === "failed"
            ? "refund_attention"
            : "refund_pending",
        { refund: { ...record.refund, status: verified.status } },
      );
      return publicReservation(record);
    }
    if (
      [
        "cancelled",
        "refunded",
        "supplier_unknown",
        "fulfilling",
        "checkout_attention",
        "refund_attention",
      ].includes(record.state)
    )
      return publicReservation(record);
    if (record.state === "supplier_pending" && record.supplierId) {
      const result = await providers.read(record);
      if (result.confirmed && result.reference) {
        record = store.update(record, "confirmed", result);
        store.event(record, "reservation.confirmed");
      }
      return publicReservation(record);
    }
    if (record.state !== "payment_pending") return publicReservation(record);
    const verified = await pay.verify(record);
    if (!verified.paid)
      return publicReservation(
        store.update(
          record,
          verified.status === "failed" ? "payment_failed" : "payment_pending",
          { payment: { ...record.payment, verifiedStatus: verified.status } },
        ),
      );
    if (!store.claim(record, "payment_pending", "fulfilling"))
      return publicReservation(store.read(owner, id));
    record = store.update(store.read(owner, id), "fulfilling", {
      payment: { ...record.payment, verifiedStatus: "captured" },
    });
    try {
      const fresh = await providers.quote(record.offer);
      if (
        fresh.totalMinor !==
          (record.offer.baseTotalMinor ?? record.offer.totalMinor) ||
        fresh.currency !== record.offer.currency ||
        Date.parse(fresh.expiresAt) <= clock()
      ) {
        record = store.update(record, "refund_attention", {
          error:
            "The fare changed or expired after payment. No supplier booking was submitted. Contact support for reconciliation or a refund.",
          receiptURL: verified.receiptURL,
          receipt: verified.receipt,
        });
        store.event(record, "reservation.attention");
        return publicReservation(record);
      }
      if (record.offer.services?.length) {
        const catalog = await providers.seats(fresh),
          services = selectAncillaries(
            fresh,
            catalog.catalog,
            record.offer.services,
          );
        if (
          services.some((s) => {
            const previous = record.offer.services.find((p) => p.id === s.id);
            return (
              !previous ||
              previous.amountMinor !== s.amountMinor ||
              previous.currency !== s.currency
            );
          })
        )
          throw Error("Ancillary changed");
        fresh.services = services;
        fresh.totalMinor = record.offer.totalMinor;
      }
      const privateData = unprotect(record.private, owner, env),
        result = await providers.book(
          fresh,
          privateData.travelers,
          privateData.contact,
          record.id,
        );
      if (
        result.confirmed &&
        result.reference &&
        typeof result.supplierId === "string" &&
        result.liveMode === record.offer.liveMode
      ) {
        record = store.update(record, "confirmed", {
          ...result,
          receiptURL: verified.receiptURL,
          receipt: verified.receipt,
        });
        store.event(record, "reservation.confirmed");
      } else {
        record = store.update(
          record,
          result.pending && result.supplierId
            ? "supplier_pending"
            : "supplier_unknown",
          {
            ...result,
            error:
              "Supplier confirmation is pending. Do not create a duplicate reservation.",
            receiptURL: verified.receiptURL,
            receipt: verified.receipt,
          },
        );
        store.event(record, "reservation.pending");
      }
      return publicReservation(record);
    } catch {
      record = store.update(record, "supplier_unknown", {
        error:
          "The supplier did not return a final outcome. Check the supplier dashboard or contact support before booking again.",
        receiptURL: verified.receiptURL,
        receipt: verified.receipt,
      });
      store.event(record, "reservation.attention");
      return publicReservation(record);
    }
  }
  async function cancelQuote(owner, id) {
    const record = store.read(owner, id);
    if (record.state !== "confirmed")
      throw fail(
        "Only a supplier-confirmed reservation can be cancelled here.",
        409,
      );
    const q = await providers.cancelQuote(record);
    if (
      typeof q.id !== "string" ||
      !Number.isFinite(Date.parse(q.expiresAt)) ||
      (q.refundMinor !== null &&
        (!Number.isSafeInteger(q.refundMinor) ||
          q.refundMinor < 0 ||
          q.refundMinor > record.offer.totalMinor)) ||
      q.currency !== record.offer.currency
    )
      throw fail("The cancellation quote requires supplier review.", 409);
    store.update(record, "confirmed", { cancellation: q });
    return q;
  }
  async function cancelConfirm(owner, input) {
    let r = store.read(owner, input.id);
    const q = r.cancellation;
    if (
      !q ||
      q.id !== input.quoteId ||
      Date.parse(q.expiresAt) <= clock() ||
      q.refundMinor === null ||
      input.confirm !== true
    )
      throw fail("Review a current cancellation and refund quote first.", 409);
    if (!store.claim(r, "confirmed", "cancelling"))
      return publicReservation(store.read(owner, r.id));
    r = store.read(owner, r.id);
    try {
      const result = await providers.cancel(r, q);
      if (!result.cancelled) throw Error();
      r = store.update(r, "cancelled");
      store.event(r, "reservation.cancelled");
      if (q.refundMinor > 0) {
        try {
          const refund = await pay.refund(
            r,
            Math.min(q.refundMinor, r.offer.totalMinor),
          );
          r = store.update(
            r,
            refund.status === "succeeded" ? "refunded" : "refund_pending",
            { refund },
          );
        } catch {
          r = store.update(r, "refund_attention", {
            error:
              "Supplier cancellation succeeded. Customer refund needs payment reconciliation.",
          });
        }
      }
      return publicReservation(r);
    } catch {
      r = store.update(r, "cancellation_unknown", {
        error:
          "Cancellation outcome is uncertain. Contact support before retrying.",
      });
      return publicReservation(r);
    }
  }
  async function changes(owner, input, confirm = false) {
    const r = store.read(owner, input.id);
    if (r.state !== "confirmed" || r.offer.provider !== "gateway")
      throw fail(
        "Changes for this provider require supported supplier servicing or customer support.",
        503,
      );
    if (!confirm) {
      const proposal = await providers.gateway("changes/quote", {
        reservationId: r.supplierId,
        request: input.request,
      });
      if (
        typeof proposal.id !== "string" ||
        !Number.isSafeInteger(proposal.additionalMinor) ||
        proposal.additionalMinor < 0 ||
        proposal.currency !== r.offer.currency ||
        !Number.isFinite(Date.parse(proposal.expiresAt))
      )
        throw fail("Invalid modification quote.", 502);
      store.update(r, "confirmed", { changeQuote: proposal });
      return proposal;
    }
    const q = r.changeQuote;
    if (
      !q ||
      q.id !== input.quoteId ||
      Date.parse(q.expiresAt) <= clock() ||
      input.confirm !== true
    )
      throw fail("Review a current modification quote.");
    if (q.additionalMinor > 0)
      throw fail(
        "This change requires an additional payment. Continue through supplier support until its BPay adjustment flow is connected.",
        409,
      );
    if (!store.claim(r, "confirmed", "changing"))
      throw fail("A change is already being processed.", 409);
    try {
      const next = await providers.gateway("changes/confirm", {
        reservationId: r.supplierId,
        quoteId: q.id,
      });
      if (!next.confirmed || !next.reference) throw Error();
      const updated = store.update(r, "confirmed", {
        reference: clean(next.reference, 100),
        changeQuote: null,
        amendedAt: clock(),
      });
      store.event(updated, "reservation.changed", {
        amendedAt: updated.amendedAt,
      });
      return publicReservation(updated);
    } catch {
      return publicReservation(
        store.update(r, "change_unknown", {
          error: "The modification outcome requires supplier review.",
        }),
      );
    }
  }
  async function fx(base, target) {
    if (!CURRENCIES.includes(base) || !CURRENCIES.includes(target))
      throw fail("Choose supported display currencies.");
    if (base === target)
      return { base, target, rate: 1, at: new Date(clock()).toISOString() };
    if (!env.TRAVEL_FX_ORIGIN)
      throw fail(
        "Connect an exchange-rate provider. Supplier currency remains the settlement currency.",
        503,
      );
    const result = (
      await requestJSON(origin(env.TRAVEL_FX_ORIGIN) + "/v1/rates", {
        method: "POST",
        body: { base, target },
        headers: { authorization: "Bearer " + (env.TRAVEL_FX_KEY || "") },
        fetcher,
      })
    ).data;
    if (
      result.base !== base ||
      result.target !== target ||
      !Number.isFinite(result.rate) ||
      result.rate <= 0 ||
      result.rate > 1e9 ||
      !Number.isFinite(Date.parse(result.at)) ||
      Math.abs(Date.parse(result.at) - clock()) > 2 * 86400000
    )
      throw fail("Exchange-rate data is unavailable or stale.", 502);
    return {
      base,
      target,
      rate: result.rate,
      at: result.at,
      source: clean(result.source, 120),
      displayOnly: true,
    };
  }
  async function checkWatch(owner, id) {
    const watch = store.watches(owner).find((w) => w.id === id);
    if (!watch) throw fail("Fare watch not found.", 404);
    const result = await providers.search(searchInput(watch.query, clock())),
      currency = watch.history.at(-1)?.currency || result.offers[0]?.currency,
      offers = result.offers.filter((o) => o.currency === currency),
      lowest = offers.reduce(
        (best, o) => Math.min(best, o.totalMinor),
        Infinity,
      ),
      at = clock();
    if (Number.isFinite(lowest)) {
      const previous = watch.history.at(-1);
      watch.history = [
        ...watch.history,
        { at, amountMinor: lowest, currency },
      ].slice(-90);
      if (
        previous &&
        previous.currency === currency &&
        lowest <= previous.amountMinor * 0.97
      ) {
        const event = {
          id: watch.id + ":" + Math.floor(at / 3600000),
          owner,
          offer: { title: "Flight price changed" },
          consent: { notifications: watch.notifications === true },
        };
        store.event(event, "fare.changed", {
          previous: previous.amountMinor,
          current: lowest,
          currency,
        });
      }
    }
    watch.lastChecked = at;
    watch.lastError = null;
    db.prepare(
      "UPDATE travel_watches SET data=?,at=? WHERE id=? AND owner=?",
    ).run(JSON.stringify(watch), at, id, owner);
    return watch;
  }
  async function support(owner, input) {
    const record = store.support(owner, input.reservationId, input.message);
    if (!env.TRAVEL_SUPPORT_ORIGIN)
      return { ...record, delivery: "not_connected" };
    try {
      const result = (
        await requestJSON(
          origin(env.TRAVEL_SUPPORT_ORIGIN) + "/v1/travel/cases",
          {
            method: "POST",
            body: {
              id: record.id,
              owner,
              message: record.message,
              reservationId: record.reservationId,
            },
            headers: {
              authorization: "Bearer " + (env.TRAVEL_SUPPORT_KEY || ""),
              "idempotency-key": record.id,
            },
            fetcher,
          },
        )
      ).data;
      if (typeof result.reference !== "string" || !result.reference.trim())
        throw fail("Support did not acknowledge the case.", 502);
      const next = {
        ...record,
        delivery: "acknowledged",
        externalReference: clean(result.reference, 160),
        supportURL: safeURL(result.url),
      };
      db.prepare("UPDATE travel_support SET data=? WHERE id=? AND owner=?").run(
        JSON.stringify(next),
        record.id,
        owner,
      );
      return next;
    } catch {
      const next = { ...record, delivery: "needs_retry" };
      db.prepare("UPDATE travel_support SET data=? WHERE id=? AND owner=?").run(
        JSON.stringify(next),
        record.id,
        owner,
      );
      return next;
    }
  }
  async function tick() {
    if (ticking) return;
    ticking = true;
    const started = clock();
    try {
      for (const row of db
        .prepare(
          "SELECT r.id,r.owner FROM travel_reservations r LEFT JOIN travel_status_poll p ON p.id=r.id WHERE (r.state IN ('payment_pending','supplier_pending','refund_pending') AND COALESCE(p.at,0)<? OR r.state='confirmed' AND COALESCE(p.at,0)<?) ORDER BY COALESCE(p.at,0) LIMIT 3",
        )
        .all(clock() - 60000, clock() - 900000)) {
        if (clock() - started > 20000) break;
        db.prepare(
          "INSERT INTO travel_status_poll VALUES(?,?) ON CONFLICT(id) DO UPDATE SET at=excluded.at",
        ).run(row.id, clock());
        try {
          await reconcile(row.owner, row.id);
        } catch {}
      }
      for (const row of db
        .prepare(
          "SELECT id,owner FROM travel_watches WHERE at<? ORDER BY at LIMIT 3",
        )
        .all(clock() - 15 * 60000)) {
        if (clock() - started > 20000) break;
        try {
          await checkWatch(row.owner, row.id);
        } catch {
          db.prepare("UPDATE travel_watches SET at=? WHERE id=?").run(
            clock(),
            row.id,
          );
        }
      }
      for (const event of db
        .prepare(
          "SELECT * FROM travel_events WHERE delivered=0 AND attempts<5 AND next<=? ORDER BY at LIMIT 10",
        )
        .all(clock())) {
        if (clock() - started > 25000) break;
        const data = JSON.parse(event.data);
        if (!data.notify || !env.TRAVEL_BCHAT_ORIGIN) {
          db.prepare("UPDATE travel_events SET delivered=2 WHERE id=?").run(
            event.id,
          );
          continue;
        }
        if (
          !db
            .prepare(
              "UPDATE travel_events SET attempts=attempts+1,next=? WHERE id=? AND attempts=?",
            )
            .run(clock() + 60000, event.id, event.attempts).changes
        )
          continue;
        try {
          await requestJSON(
            origin(env.TRAVEL_BCHAT_ORIGIN) + "/v1/reservation-updates",
            {
              method: "POST",
              body: {
                eventId: event.id,
                owner: event.owner,
                type: event.type,
                data,
              },
              headers: {
                authorization: "Bearer " + (env.TRAVEL_BCHAT_KEY || ""),
                "idempotency-key": event.id,
              },
              fetcher,
              timeout: 5000,
            },
          );
          db.prepare("UPDATE travel_events SET delivered=1 WHERE id=?").run(
            event.id,
          );
        } catch {
          db.prepare("UPDATE travel_events SET next=? WHERE id=?").run(
            clock() + Math.min(3600000, 30000 * 2 ** event.attempts),
            event.id,
          );
        }
      }
    } finally {
      ticking = false;
    }
  }
  async function handle(owner, operation, method, input = {}) {
    switch (operation) {
      case "capabilities":
        return capabilities();
      case "payment-readiness":
        return pay.readiness(store.readQuote(owner, input.quoteId).offer);
      case "search":
        return search(owner, input);
      case "flexible": {
        const q = searchInput(input, clock());
        if (q.category !== "flights")
          throw fail("Flexible dates are available for flight searches.");
        const results = await Promise.all(
          Array.from({ length: 7 }, (_, i) => i - 3).map(async (shift) => {
            try {
              const query = searchInput(calendarShift(q, shift), clock()),
                value = await providers.search(query),
                currency = value.offers[0]?.currency,
                prices = value.offers
                  .filter((o) => o.currency === currency)
                  .map((o) => o.totalMinor);
              return {
                date: query.slices[0].date,
                totalMinor: prices.length ? Math.min(...prices) : null,
                currency,
                available: prices.length > 0,
              };
            } catch {
              return {
                date: calendarShift(q, shift).slices[0].date,
                totalMinor: null,
                currency: null,
                available: false,
              };
            }
          }),
        );
        return {
          days: results,
          source: "Connected supplier searches",
          retrievedAt: new Date(clock()).toISOString(),
        };
      }
      case "quote":
        return quote(owner, input.offerId, input.services || []);
      case "checkout":
        return checkout(owner, input);
      case "reconcile":
        return reconcile(owner, input.id);
      case "bookings":
        return { bookings: store.reservations(owner).map(publicReservation) };
      case "itinerary":
        return {
          reservations: store
            .reservations(owner)
            .filter((r) => r.state === "confirmed")
            .map(publicReservation),
          groups: store.groups(owner),
        };
      case "cancel-quote":
        return cancelQuote(owner, input.id);
      case "cancel-confirm":
        return cancelConfirm(owner, input);
      case "change-quote":
        return changes(owner, input);
      case "change-confirm":
        return changes(owner, input, true);
      case "seats": {
        const { offer } = store.offer(owner, input.offerId);
        return providers.seats(offer);
      }
      case "operations":
        return providers.operations(input.kind, input);
      case "fx":
        return fx(input.base, input.target);
      case "watches":
        return method === "GET"
          ? { watches: store.watches(owner) }
          : method === "DELETE"
            ? store.removeWatch(owner, input.id)
            : store.watch(owner, searchInput(input.query, clock()));
      case "watch-check":
        return checkWatch(owner, input.id);
      case "events":
        return { events: store.events(owner) };
      case "reviews":
        return store.review(
          owner,
          input.id,
          input.rating,
          input.text,
          safeURL(input.photoURL),
        );
      case "support":
        return method === "GET"
          ? { cases: store.cases(owner) }
          : support(owner, input);
      case "groups":
        return method === "GET"
          ? { groups: store.groups(owner) }
          : store.group(owner, input.title);
      case "invite":
        return store.invite(owner, input.id, input.permission);
      case "join":
        return store.join(owner, input.token);
      case "plans":
        return store.plan(owner, input.id, input.revision, input.plans);
      default:
        throw fail("Travel endpoint unavailable.", 404);
    }
  }
  return {
    store,
    capabilities,
    handle,
    tick,
    search,
    quote,
    checkout,
    reconcile,
    cancelQuote,
    cancelConfirm,
  };
}
