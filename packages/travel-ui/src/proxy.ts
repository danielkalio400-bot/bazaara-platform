import { NextRequest } from "next/server";
const allowed: Record<string, string[]> = {
  session: ["GET"],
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
export async function travelProxy(req: NextRequest, operation: string) {
  const error = (message: string, status: number) =>
    Response.json(
      { error: message },
      { status, headers: { "cache-control": "private, no-store" } },
    );
  if (!allowed[operation]?.includes(req.method) || req.nextUrl.search)
    return error("Travel endpoint unavailable.", 404);
  let expected: string;
  try {
    const host = req.headers.get("host");
    if (!host || /[\s,\/\\?#@]/.test(host)) throw Error();
    expected = new URL(req.nextUrl.protocol + "//" + host).origin;
  } catch {
    return error("Invalid request origin.", 400);
  }
  if (
    req.method !== "GET" &&
    (req.headers.get("origin") !== expected ||
      req.headers.get("sec-fetch-site") === "cross-site")
  )
    return error("Cross-site request rejected.", 403);
  try {
    const base = new URL(
      process.env.BOOKING_API_ORIGIN || "http://127.0.0.1:4072",
    );
    if (
      base.username ||
      base.password ||
      base.pathname !== "/" ||
      base.search ||
      base.hash ||
      (base.protocol !== "https:" &&
        !(
          base.protocol === "http:" &&
          ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname)
        ))
    )
      throw Error();
    async function bounded(
      stream: ReadableStream<Uint8Array> | null,
      max: number,
    ) {
      if (!stream) return Buffer.alloc(0);
      const reader = stream.getReader(),
        chunks: Uint8Array[] = [];
      let size = 0;
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.length;
          if (size > max) {
            await reader.cancel();
            throw Error("size");
          }
          chunks.push(value);
        }
      } finally {
        reader.releaseLock();
      }
      return Buffer.concat(chunks);
    }
    const body =
        req.method === "GET" ? undefined : await bounded(req.body, 120000),
      response = await fetch(
        base.origin +
          (operation === "session" ? "/v1/session" : "/v1/travel/" + operation),
        {
          method: req.method,
          body,
          redirect: "error",
          cache: "no-store",
          signal: AbortSignal.any([req.signal, AbortSignal.timeout(90000)]),
          headers: {
            accept: "application/json",
            cookie: req.headers.get("cookie") || "",
            ...(req.headers.get("x-booking-account")
              ? { "x-booking-account": req.headers.get("x-booking-account")! }
              : {}),
            ...(body
              ? {
                  "content-type": "application/json",
                  origin:
                    process.env.BOOKING_APP_ORIGIN || "http://localhost:3072",
                }
              : {}),
          },
        },
      );
    const bytes = await bounded(response.body, 4000000);
    return new Response(bytes, {
      status: response.status,
      headers: {
        "content-type": "application/json",
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch {
    return error(
      "The Booking service is unavailable or did not return a final result. Check existing reservations before retrying a purchase.",
      503,
    );
  }
}
