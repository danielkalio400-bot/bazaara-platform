import {
  fail,
  clean,
  moneyMinor,
} from "../../../../packages/travel-ui/src/model.mjs";
const id = (v) =>
  typeof v === "string" && /^[A-Za-z0-9_-]{1,160}$/.test(v) ? v : null;
export function duffelAncillaries(offer, details, maps) {
  const catalog = [],
    seatMaps = [];
  for (const s of (details.available_services || []).slice(0, 200)) {
    if (
      s.type !== "baggage" ||
      !id(s.id) ||
      s.total_currency !== offer.currency
    )
      continue;
    catalog.push({
      id: s.id,
      type: "baggage",
      label: "Additional baggage",
      amountMinor: moneyMinor(s.total_amount, s.total_currency),
      currency: s.total_currency,
      maxQuantity: Number.isInteger(s.maximum_quantity)
        ? Math.min(9, Math.max(1, s.maximum_quantity))
        : 1,
      passengerIds: (s.passenger_ids || []).filter(id).slice(0, 9),
      segmentIds: (s.segment_ids || []).filter(id).slice(0, 48),
    });
  }
  for (const map of (Array.isArray(maps) ? maps : []).slice(0, 48)) {
    if (!id(map.segment_id)) continue;
    const cabins = [];
    for (const c of (map.cabins || []).slice(0, 8)) {
      const rows = [];
      for (const row of (c.rows || []).slice(0, 160)) {
        const sections = [];
        for (const section of (row.sections || []).slice(0, 6)) {
          const elements = [];
          for (const element of (section.elements || []).slice(0, 20)) {
            if (element.type !== "seat") {
              elements.push({
                type: ["empty", "bassinet", "exit_row"].includes(element.type)
                  ? element.type
                  : "empty",
              });
              continue;
            }
            const services = [];
            for (const service of (element.available_services || []).slice(
              0,
              9,
            )) {
              if (
                !id(service.id) ||
                !offer.passengerIds?.includes(service.passenger_id) ||
                service.total_currency !== offer.currency
              )
                continue;
              const value = {
                id: service.id,
                type: "seat",
                label: "Seat " + clean(element.designator, 12),
                designator: clean(element.designator, 12),
                passengerId: service.passenger_id,
                passengerIndex: offer.passengerIds.indexOf(
                  service.passenger_id,
                ),
                segmentId: map.segment_id,
                amountMinor: moneyMinor(
                  service.total_amount,
                  service.total_currency,
                ),
                currency: service.total_currency,
                maxQuantity: 1,
              };
              catalog.push(value);
              services.push(value.id);
            }
            elements.push({
              type: "seat",
              designator: clean(element.designator, 12),
              services,
            });
          }
          sections.push({ elements });
        }
        rows.push({ sections });
      }
      cabins.push({ deck: Number.isInteger(c.deck) ? c.deck : 0, rows });
    }
    seatMaps.push({ segmentId: map.segment_id, cabins });
  }
  return { catalog: catalog.slice(0, 5000), seatMaps };
}
export function validateAncillaries(offer, raw) {
  if (!raw || !Array.isArray(raw.catalog) || raw.catalog.length > 5000)
    throw fail("Ancillaries are unavailable.", 502);
  const catalog = raw.catalog.map((s) => {
    if (
      !id(s.id) ||
      !Number.isSafeInteger(s.amountMinor) ||
      s.amountMinor < 0 ||
      s.amountMinor > 1e12 ||
      s.currency !== offer.currency ||
      !["seat", "baggage"].includes(s.type) ||
      !Number.isInteger(s.maxQuantity) ||
      s.maxQuantity < 1 ||
      s.maxQuantity > 9
    )
      throw fail("Invalid supplier ancillary.", 502);
    return {
      id: s.id,
      type: s.type,
      label: clean(s.label, 120),
      amountMinor: s.amountMinor,
      currency: s.currency,
      maxQuantity: s.maxQuantity,
      ...(s.type === "seat"
        ? {
            passengerId: clean(s.passengerId, 160),
            passengerIndex: Number.isInteger(s.passengerIndex)
              ? s.passengerIndex
              : 0,
            segmentId: clean(s.segmentId, 160),
            designator: clean(s.designator, 12),
          }
        : {}),
    };
  });
  return { catalog, seatMaps: [] };
}
export function selectAncillaries(offer, catalog, raw) {
  if (!Array.isArray(raw) || raw.length > 30)
    throw fail("Choose up to 30 ancillary services.");
  const ids = new Set(),
    passengers = new Set(),
    seats = new Set();
  return raw.map((choice) => {
    const s = catalog.find((s) => s.id === choice?.id);
    if (
      !s ||
      ids.has(s.id) ||
      !Number.isInteger(choice.quantity) ||
      choice.quantity < 1 ||
      choice.quantity > s.maxQuantity
    )
      throw fail("An ancillary is unavailable or its quantity is invalid.");
    ids.add(s.id);
    if (s.type === "seat") {
      const p = s.passengerId + ":" + s.segmentId,
        seat = s.segmentId + ":" + s.designator;
      if (passengers.has(p) || seats.has(seat) || choice.quantity !== 1)
        throw fail(
          "Choose one seat per traveler per segment; a seat cannot be shared.",
        );
      passengers.add(p);
      seats.add(seat);
    }
    return { ...s, quantity: choice.quantity };
  });
}
