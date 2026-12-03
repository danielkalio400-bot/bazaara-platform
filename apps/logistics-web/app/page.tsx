"use client";

import {
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

type Point = { latitude: number; longitude: number };

type FoodEconomics = {
  courierGrossMinor: number;
  goCommissionBps: number;
  goCommissionMinor: number;
  courierNetMinor: number;
  courierPayoutMinor: number;
};

type FoodDelivery = {
  id: string;
  orderNumber: string;
  status: string;
  currency: string;
  tipMinor: number;
  restaurant: { name: string };
  items: Array<{ quantity: number; name: string }>;
  economics: FoodEconomics | null;
  pickup: Point | null;
  pickupDistanceMeters: number | null;
  deliveryPinVerified: boolean;
  dropoff: Point | null;
};

type FoodOffersResponse = {
  offers: FoodDelivery[];
  rules: {
    maxPickupDistanceMeters: number;
    maxPickupEtaSeconds: number;
    goCommissionBps: number;
  };
};

type FoodHistory = {
  deliveries: FoodDelivery[];
  summary: {
    deliveredCount: number;
    todayDeliveredCount: number;
    todayPayoutMinor: number;
    recentPayoutMinor: number;
  };
};

type ParcelOffer = {
  id: string;
  publicCode: string;
  trackingCode: string;
  status: string;
  scheduledFor: string | null;
  pickup: unknown;
  dropoff: unknown;
  serviceLevel: string;
  weightGrams: number;
  distanceMeters: number | null;
  etaMinutes: number;
  currency: string;
  amountMinor: number;
  pickupDistanceMeters: number | null;
  economics: {
    grossMinor: number;
    platformFeeBps: number;
    platformFeeMinor: number;
    courierPayoutMinor: number;
  };
};

type ParcelHistory = {
  deliveries: ParcelOffer[];
  summary: {
    deliveredCount: number;
    todayDeliveredCount: number;
    todayPayoutMinor: number;
    recentPayoutMinor: number;
  };
};

type SupportCase = {
  id: string;
  category: string;
  subject: string;
  status: string;
  priority: string;
  lastActivityAt: string;
};

type Tab = "cockpit" | "earnings" | "support" | "profile";
type ApiFailure = Error & { status?: number; code?: string };

const BAZID =
  process.env.NEXT_PUBLIC_BAZID_BASE_URL ?? "http://localhost:3004";


function money(minor = 0, currency = "NGN") {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(minor / 100);
}

function distance(meters: number | null | undefined) {
  if (meters == null) return "Distance pending";
  return meters < 1000
    ? `${Math.round(meters)} m`
    : `${(meters / 1000).toFixed(1)} km`;
}

function label(value: string) {
  return value.replaceAll("_", " ").toLowerCase().replace(/^./, (c) => c.toUpperCase());
}

function locationLabel(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "Location";
  const row = value as Record<string, unknown>;
  return typeof row.label === "string" ? row.label : "Location";
}

function pointFromUnknown(value: unknown): Point | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  return typeof row.latitude === "number" && typeof row.longitude === "number"
    ? { latitude: row.latitude, longitude: row.longitude }
    : null;
}

async function request<T>(
  path: string,
  init: RequestInit & {
    bodyJson?: unknown;
    idempotencyKey?: string;
  } = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("accept", "application/json");
  if (init.bodyJson !== undefined) headers.set("content-type", "application/json");
  if (init.idempotencyKey) headers.set("idempotency-key", init.idempotencyKey);

  const requestInit: RequestInit = {
    ...init,
    signal: init.signal ?? AbortSignal.timeout(15000),
    headers,
    body:
      init.bodyJson === undefined
        ? init.body
        : JSON.stringify(init.bodyJson),
    credentials: "include",
    cache: "no-store",
  };

  let response: Response | null = null;
  let lastError: unknown = null;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      response = await fetch(`/api/bazaara-platform${path}`, requestInit);
      break;
    } catch (cause) {
      lastError = cause;
      if (attempt < 2) {
        await new Promise((resolve) =>
          window.setTimeout(resolve, attempt === 0 ? 250 : 700),
        );
      }
    }
  }

  if (!response) {
    throw new Error(
      `GO network request failed: ${
        lastError instanceof Error ? lastError.message : String(lastError)
      }`,
    );
  }

  const contentType = response.headers.get("content-type") ?? "";
  const payload = contentType.includes("application/json")
    ? await response.json().catch(() => null)
    : await response.text().catch(() => "");

  if (!response.ok) {
    const nested =
      payload &&
      typeof payload === "object" &&
      payload !== null &&
      "error" in payload &&
      typeof (payload as { error?: unknown }).error === "object"
        ? (payload as { error: { message?: string; code?: string } }).error
        : null;

    const message =
      nested?.message ??
      (payload &&
      typeof payload === "object" &&
      payload !== null &&
      "message" in payload
        ? String((payload as { message?: unknown }).message ?? "")
        : "") ??
      `Bazaara API returned ${response.status}`;

    const error = new Error(
      message || `Bazaara API returned ${response.status}`,
    ) as ApiFailure;
    error.status = response.status;
    error.code = nested?.code;
    throw error;
  }

  return payload as T;
}

function signIn() {
  const returnTo = window.location.href;
  window.location.href = `${BAZID.replace(
    /\/$/,
    "",
  )}/bazid/sign-in?returnTo=${encodeURIComponent(returnTo)}`;
}

function locate(): Promise<Point> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("This browser does not support location services."));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        }),
      (error) =>
        reject(
          new Error(
            error.code === error.PERMISSION_DENIED
              ? "Location permission is required to receive nearby GO offers."
              : "GO could not read your current location.",
          ),
        ),
      {
        enableHighAccuracy: true,
        timeout: 12_000,
        maximumAge: 10_000,
      },
    );
  });
}

function BazaaraGoPage() {
  const [tab, setTab] = useState<Tab>("cockpit");
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [courierAuthorized, setCourierAuthorized] = useState(false);
  const [online, setOnline] = useState(false);
  const [point, setPoint] = useState<Point | null>(null);
  const [foodOffers, setFoodOffers] = useState<FoodDelivery[]>([]);
  const [foodDeliveries, setFoodDeliveries] = useState<FoodDelivery[]>([]);
  const [foodHistory, setFoodHistory] = useState<FoodHistory>({
    deliveries: [],
    summary: {
      deliveredCount: 0,
      todayDeliveredCount: 0,
      todayPayoutMinor: 0,
      recentPayoutMinor: 0,
    },
  });
  const [parcelOffers, setParcelOffers] = useState<ParcelOffer[]>([]);
  const [parcelDeliveries, setParcelDeliveries] = useState<ParcelOffer[]>([]);
  const [parcelHistory, setParcelHistory] = useState<ParcelHistory>({
    deliveries: [],
    summary: {
      deliveredCount: 0,
      todayDeliveredCount: 0,
      todayPayoutMinor: 0,
      recentPayoutMinor: 0,
    },
  });
  const [supportCases, setSupportCases] = useState<SupportCase[]>([]);
  const [capabilities, setCapabilities] = useState<{
    commissionBps: number;
    maxCourierPickupDistanceMeters: number;
    region: string;
    currency: string;
    advancePaymentRequired: boolean;
  } | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [deliveryCode, setDeliveryCode] = useState("");
  const [foodPin, setFoodPin] = useState("");
  const [supportForm, setSupportForm] = useState({
    category: "GO",
    subject: "",
    description: "",
  });

  const pointRef = useRef<Point | null>(null);
  const tickInFlight = useRef(false);

  const activeFood = foodDeliveries[0] ?? null;
  const activeParcel = parcelDeliveries[0] ?? null;

  const loadSupportAndCapabilities = useCallback(async () => {
    const results = await Promise.allSettled([
      request<{cases: SupportCase[]}>("/v1/support/cases"),
      request<NonNullable<typeof capabilities>>("/v1/logistics/capabilities"),
    ]);
    if (results[0].status === "fulfilled") setSupportCases(results[0].value.cases.filter(item => ["GO", "LOGISTICS", "DELIVERY", "PAYMENT", "ACCOUNT"].includes(item.category)));
    if (results[1].status === "fulfilled") setCapabilities(results[1].value);
  }, []);

  const loadCourier = useCallback(
    async (optionalPoint?: Point) => {
      const current = optionalPoint ?? pointRef.current;

      try {
        const [foodJobs, foodPast, parcelJobs, parcelPast] = await Promise.all([
          request<{ deliveries: FoodDelivery[] }>("/v1/go/food/deliveries"),
          request<FoodHistory>("/v1/go/food/history"),
          request<{ deliveries: ParcelOffer[] }>("/v1/logistics/courier/deliveries"),
          request<ParcelHistory>("/v1/logistics/courier/history"),
        ]);
        setSignedIn(true);
        setCourierAuthorized(true);
        setFoodDeliveries(foodJobs.deliveries);
        setFoodHistory(foodPast);
        setParcelDeliveries(parcelJobs.deliveries);
        setParcelHistory(parcelPast);

        if (online && current && !foodJobs.deliveries.length) {
          const food = await request<FoodOffersResponse>(
            `/v1/go/food/offers?latitude=${encodeURIComponent(
              current.latitude,
            )}&longitude=${encodeURIComponent(current.longitude)}`,
          );
          setFoodOffers(food.offers);
        } else {
          setFoodOffers([]);
        }

        if (online && current && !parcelJobs.deliveries.length) {
          const parcel = await request<{ offers: ParcelOffer[] }>(
            `/v1/logistics/courier/offers?latitude=${encodeURIComponent(
              current.latitude,
            )}&longitude=${encodeURIComponent(current.longitude)}`,
          );
          setParcelOffers(parcel.offers);
        } else {
          setParcelOffers([]);
        }
      } catch (cause) {
        const failure = cause as ApiFailure;
        if (failure.status === 401) { setSignedIn(false); setCourierAuthorized(false); return; }
        if (failure.status === 403) {
          setSignedIn(true);
          setCourierAuthorized(false);
          setOnline(false);
          setFoodOffers([]);
          setParcelOffers([]);
          setFoodDeliveries([]);
          setParcelDeliveries([]);
          return;
        }
        if (failure.status !== 401) setError(failure.message);
      }
    },
    [online],
  );

  const refresh = useCallback(
    async (optionalPoint?: Point) => {
      await loadCourier(optionalPoint);
      await loadSupportAndCapabilities();
    },
    [loadCourier, loadSupportAndCapabilities],
  );

  useEffect(() => {
    const stored = window.localStorage.getItem("bazaara.go.web.online");
    if (stored === "1") setOnline(true);
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!signedIn || !courierAuthorized || !online) return;

    let cancelled = false;

    const tick = async () => {
      if (tickInFlight.current) return;
      tickInFlight.current = true;

      try {
        const current = await locate();
        if (cancelled) return;
        pointRef.current = current;
        setPoint(current);

        if (activeFood) {
          await request(`/v1/go/food/deliveries/${activeFood.id}/location`, {
            method: "POST",
            bodyJson: current,
          }).catch(() => undefined);
        }

        if (activeParcel) {
          await request(
            `/v1/logistics/courier/bookings/${activeParcel.id}/location`,
            {
              method: "POST",
              bodyJson: current,
            },
          ).catch(() => undefined);
        }

        await loadCourier(current);
      } catch (cause) {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : "Could not update live location.");
        }
      } finally {
        tickInFlight.current = false;
      }
    };

    void tick();
    const timer = window.setInterval(() => void tick(), 15_000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [
    activeFood?.id,
    activeParcel?.id,
    courierAuthorized,
    loadCourier,
    online,
    signedIn,
  ]);

  async function toggleOnline() {
    if (!courierAuthorized) {
      setError("This BazID does not have GO courier access.");
      return;
    }

    setBusy("online");
    try {
      if (online) {
        setOnline(false);
        setFoodOffers([]);
        setParcelOffers([]);
        window.localStorage.removeItem("bazaara.go.web.online");
        return;
      }

      const current = await locate();
      pointRef.current = current;
      setPoint(current);
      setOnline(true);
      window.localStorage.setItem("bazaara.go.web.online", "1");
      await loadCourier(current);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not change online status.");
    } finally {
      setBusy("");
    }
  }

  async function acceptFood(job: FoodDelivery) {
    if (!point) return;
    setBusy(`food:${job.id}`);
    try {
      await request(`/v1/go/food/offers/${job.id}/accept`, {
        method: "POST",
        bodyJson: point,
      });
      setNotice(`${job.restaurant.name} delivery accepted.`);
      await loadCourier(point);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not accept Food delivery.");
    } finally {
      setBusy("");
    }
  }

  async function acceptParcel(job: ParcelOffer) {
    if (!point) { setError("Go online and share your location before accepting a delivery."); return; }
    setBusy(`parcel:${job.id}`);
    try {
      await request(`/v1/logistics/courier/offers/${job.id}/accept`, {
        method: "POST",
        bodyJson: point,
      });
      setNotice(`${job.publicCode} accepted.`);
      await loadCourier(point ?? undefined);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not accept parcel.");
    } finally {
      setBusy("");
    }
  }

  async function foodStatus(next: "PICKED_UP" | "ON_THE_WAY" | "DELIVERED") {
    if (!activeFood) return;
    setBusy(`food-status:${next}`);
    try {
      const current = await locate();
      await request(`/v1/go/food/deliveries/${activeFood.id}/status`, {
        method: "PATCH",
        bodyJson: { status: next, ...current },
      });
      setNotice(`Food delivery moved to ${label(next)}.`);
      await loadCourier(current);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update Food delivery.");
    } finally {
      setBusy("");
    }
  }

  async function verifyFoodPin() {
    if (!activeFood || foodPin.length !== 4) return;
    setBusy("food-pin");
    try {
      await request(`/v1/go/food/deliveries/${activeFood.id}/verify-pin`, {
        method: "POST",
        bodyJson: { pin: foodPin },
      });
      setFoodPin("");
      setNotice("Food delivery PIN verified.");
      await loadCourier(point ?? undefined);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not verify PIN.");
    } finally {
      setBusy("");
    }
  }

  async function parcelStatus(
    next: "PICKED_UP" | "IN_TRANSIT" | "DELIVERED" | "FAILED" | "RETURNING" | "RETURNED",
  ) {
    if (!activeParcel) return;
    setBusy(`parcel-status:${next}`);
    try {
      const verificationCode =
        next === "PICKED_UP" || next === "DELIVERED" ? deliveryCode : undefined;
      await request(`/v1/logistics/bookings/${activeParcel.id}/status`, {
        method: "PATCH",
        bodyJson: {
          status: next,
          verificationCode,
          reason: next === "FAILED" ? "Courier delivery attempt failed" : undefined,
        },
      });
      setDeliveryCode("");
      setNotice(`${activeParcel.publicCode} moved to ${label(next)}.`);
      await refresh(point ?? undefined);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update parcel.");
    } finally {
      setBusy("");
    }
  }

  async function createSupportCase(event: FormEvent) {
    event.preventDefault();
    setBusy("support");
    try {
      await request("/v1/support/cases", {
        method: "POST",
        bodyJson: {
          category: supportForm.category,
          subject: supportForm.subject,
          description: supportForm.description,
          channel: "GO",
          context: {
            surface: "BAZAARA_GO_WEB",
            online,
            courierAuthorized,
          },
        },
      });
      setSupportForm({ category: "GO", subject: "", description: "" });
      setNotice("Support case opened with Operations.");
      await loadSupportAndCapabilities();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not contact support.");
    } finally {
      setBusy("");
    }
  }

  const combinedToday =
    foodHistory.summary.todayPayoutMinor +
    parcelHistory.summary.todayPayoutMinor;
  const combinedRecent =
    foodHistory.summary.recentPayoutMinor +
    parcelHistory.summary.recentPayoutMinor;

  const activeCount = foodDeliveries.length + parcelDeliveries.length;
  const offerCount = foodOffers.length + parcelOffers.length;

  if (signedIn === null) {
    return (
      <main className="go-v4-loading">
        <div className="go-v4-spinner" />
        <strong>{error ? "Could not connect to Logistics" : "Connecting Logistics"}</strong>
        {error ? <><p role="alert">{error}</p><button onClick={() => { setError(""); void refresh(); }}>Try again</button><button onClick={signIn}>Sign in with BazID</button></> : null}
        <span>Dispatch · Pay · Support</span>
      </main>
    );
  }

  if (!signedIn) {
    return (
      <main className="go-v4-auth">
        <section>
          <div className="go-v4-auth-brand"><b>GO</b><span>GO</span></div>
          <span className="go-v4-kicker">ONE DELIVERY NETWORK</span>
          <h1>Food, parcels and Bazaara commerce. One movement layer.</h1>
          <p>
            Sign in with your courier BazID to receive jobs, complete deliveries and view your earnings.
            Advance payment, courier earnings and support remain connected to Wallet and BazID.
          </p>
          <button onClick={signIn}>Continue with BazID</button>
        </section>
      </main>
    );
  }

  return (
    <div className="go-v4-shell">
      <aside className="go-v4-sidebar">
        <a href="/" className="go-v4-logo">
          <b>GO</b>
          <span><strong>BAZAARA</strong><small>GO</small></span>
        </a>

        <div className="go-v4-presence">
          <span className={online ? "online" : ""} />
          <div>
            <strong>{courierAuthorized ? (online ? "Courier online" : "Courier offline") : "Courier access required"}</strong>
            <small>{courierAuthorized ? `${offerCount} nearby offers` : "Contact Operations for courier access"}</small>
          </div>
        </div>

        <nav>
          {([
            ["cockpit", "GO", "Home", "Your delivery workspace"],
            ["earnings", "ER", "Earnings", "Go payouts and history"],
            ["support", "SP", "Support", "Operations case inbox"],
            ["profile", "ID", "Profile", "BazID, access and rules"],
          ] as Array<[Tab, string, string, string]>).map(([key, short, title, detail]) => (
            <button key={key} className={tab === key ? "active" : ""} onClick={() => setTab(key)}>
              <span>{short}</span>
              <div><strong>{title}</strong><small>{detail}</small></div>
            </button>
          ))}
        </nav>

        <div className="go-v4-side-foot">
          <span>BAZAARA NETWORK</span>
          <small>Advance-paid parcel delivery · Final-mile commerce</small>
        </div>
      </aside>

      <div className="go-v4-workspace">
        <header className="go-v4-topbar">
          <div>
            <span className="go-v4-kicker">GO</span>
            <strong>{tab === "cockpit" ? "Your workspace" : label(tab)}</strong>
          </div>
          <div className="go-v4-top-actions">
            <a href="http://localhost:3010">Wallet</a>
            <button
              className={online ? "online" : ""}
              disabled={busy === "online" || !courierAuthorized}
              onClick={() => void toggleOnline()}
            >
              {busy === "online" ? "…" : online ? "● ONLINE" : courierAuthorized ? "GO ONLINE" : "ACCESS REQUIRED"}
            </button>
          </div>
        </header>

        <main className="go-v4-main">
          {error ? <div className="go-v4-alert">{error}<button onClick={() => setError("")}>×</button></div> : null}
          {notice ? <div className="go-v4-notice">{notice}<button onClick={() => setNotice("")}>×</button></div> : null}

          {tab === "cockpit" ? (
            <>
              <section className="go-v4-hero">
                <div>
                  <span className="go-v4-kicker">COURIER WORKSPACE</span>
                  <h1>Ready for your next delivery?</h1>
                  <p>
                    Manage your deliveries and earnings in one place. Payments settle through
                    Wallet and every issue can escalate into Operations Support.
                  </p>
                </div>
                <div className="go-v4-hero-stats">
                  <article><span>ACTIVE</span><strong>{activeCount}</strong><small>assigned jobs</small></article>
                  <article><span>OFFERS</span><strong>{offerCount}</strong><small>nearby & eligible</small></article>
                  <article><span>TODAY</span><strong>{money(combinedToday)}</strong><small>courier payout</small></article>
                </div>
              </section>

              {!courierAuthorized ? (
                <section className="go-v4-panel go-v4-access-card">
                  <div><span className="go-v4-kicker">COURIER ACCESS</span><h2>Courier access required</h2><p>This BazID does not have courier permission. Contact Operations to review your courier access.</p></div>
                  <button onClick={() => setTab("support")}>Contact Operations</button>
                </section>
              ) : null}

              {activeFood ? (
                <section className="go-v4-panel go-v4-active-card">
                  <div className="go-v4-card-head">
                    <div><span className="go-v4-kicker">ACTIVE FOOD</span><h2>{activeFood.restaurant.name}</h2><p>{activeFood.orderNumber} · {label(activeFood.status)}</p></div>
                    <strong>{money(activeFood.economics?.courierPayoutMinor ?? 0, activeFood.currency)}</strong>
                  </div>
                  <div className="go-v4-route">
                    <button onClick={() => {
                      if (activeFood.pickup) window.open(`https://www.google.com/maps/search/?api=1&query=${activeFood.pickup.latitude},${activeFood.pickup.longitude}`, "_blank", "noopener,noreferrer");
                    }}>Navigate pickup</button>
                    <span>→</span>
                    <button onClick={() => {
                      if (activeFood.dropoff) window.open(`https://www.google.com/maps/search/?api=1&query=${activeFood.dropoff.latitude},${activeFood.dropoff.longitude}`, "_blank", "noopener,noreferrer");
                    }}>Navigate customer</button>
                  </div>
                  <div className="go-v4-job-actions">
                    {activeFood.status === "READY" ? <button onClick={() => void foodStatus("PICKED_UP")}>Confirm pickup</button> : null}
                    {activeFood.status === "PICKED_UP" ? <button onClick={() => void foodStatus("ON_THE_WAY")}>Start delivery</button> : null}
                    {activeFood.status === "ON_THE_WAY" ? (
                      <>
                        <input value={foodPin} onChange={(e) => setFoodPin(e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="4-digit customer PIN" />
                        <button onClick={() => void verifyFoodPin()}>Verify PIN</button>
                        <button disabled={!activeFood.deliveryPinVerified} onClick={() => void foodStatus("DELIVERED")}>Complete Food delivery</button>
                      </>
                    ) : null}
                  </div>
                </section>
              ) : null}

              {activeParcel ? (
                <section className="go-v4-panel go-v4-active-card parcel">
                  <div className="go-v4-card-head">
                    <div><span className="go-v4-kicker">ACTIVE PARCEL</span><h2>{activeParcel.publicCode}</h2><p>{locationLabel(activeParcel.pickup)} → {locationLabel(activeParcel.dropoff)}</p></div>
                    <strong>{money(activeParcel.economics.courierPayoutMinor, activeParcel.currency)}</strong>
                  </div>
                  <div className="go-v4-progress">
                    {["ASSIGNED","PICKED_UP","IN_TRANSIT","DELIVERED"].map((item) => <span key={item} className={activeParcel.status === item ? "active" : ""}>{label(item)}</span>)}
                  </div>
                  <div className="go-v4-job-actions">
                    {activeParcel.status === "ASSIGNED" ? (
                      <>
                        <input value={deliveryCode} onChange={(e) => setDeliveryCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6-digit pickup code" />
                        <button disabled={deliveryCode.length !== 6} onClick={() => void parcelStatus("PICKED_UP")}>Verify pickup</button>
                      </>
                    ) : null}
                    {activeParcel.status === "PICKED_UP" ? <button onClick={() => void parcelStatus("IN_TRANSIT")}>Start transit</button> : null}
                    {activeParcel.status === "IN_TRANSIT" ? (
                      <>
                        <input value={deliveryCode} onChange={(e) => setDeliveryCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6-digit delivery code" />
                        <button disabled={deliveryCode.length !== 6} onClick={() => void parcelStatus("DELIVERED")}>Complete parcel</button>
                        <button className="danger" onClick={() => void parcelStatus("FAILED")}>Attempt failed</button>
                      </>
                    ) : null}
                    {activeParcel.status === "FAILED" ? <button onClick={() => void parcelStatus("RETURNING")}>Return to sender</button> : null}
                    {activeParcel.status === "RETURNING" ? <button onClick={() => void parcelStatus("RETURNED")}>Confirm returned</button> : null}
                  </div>
                </section>
              ) : null}

              {courierAuthorized && online && !activeCount ? (
                <div className="go-v4-offer-grid">
                  {foodOffers.map((job) => (
                    <article className="go-v4-offer" key={`food-${job.id}`}>
                      <span className="go-v4-type food">FOOD</span>
                      <h3>{job.restaurant.name}</h3>
                      <p>{job.orderNumber} · {distance(job.pickupDistanceMeters)} to pickup</p>
                      <div><span>You receive</span><strong>{money(job.economics?.courierPayoutMinor ?? 0, job.currency)}</strong></div>
                      <button disabled={busy === `food:${job.id}`} onClick={() => void acceptFood(job)}>Accept Food delivery</button>
                    </article>
                  ))}
                  {parcelOffers.map((job) => (
                    <article className="go-v4-offer parcel" key={`parcel-${job.id}`}>
                      <span className="go-v4-type parcel">PARCEL</span>
                      <h3>{job.publicCode}</h3>
                      <p>{locationLabel(job.pickup)} → {locationLabel(job.dropoff)}</p>
                      <p>{distance(job.pickupDistanceMeters)} to pickup · {job.serviceLevel}</p>
                      <div><span>You receive</span><strong>{money(job.economics.courierPayoutMinor, job.currency)}</strong></div>
                      <button disabled={busy === `parcel:${job.id}`} onClick={() => void acceptParcel(job)}>Accept parcel</button>
                    </article>
                  ))}
                  {!offerCount ? <div className="go-v4-empty">No eligible jobs right now. GO filters out pickups outside your configured distance.</div> : null}
                </div>
              ) : null}
            </>
          ) : null}

          {tab === "earnings" ? (
            <>
              <section className="go-v4-section-head"><div><span className="go-v4-kicker">GO EARNINGS</span><h1>Your earnings.</h1><p>Food and parcel courier earnings settle to Wallet after verified completion.</p></div></section>
              <section className="go-v4-money-grid">
                <article><span>TODAY</span><strong>{money(combinedToday)}</strong><small>{foodHistory.summary.todayDeliveredCount + parcelHistory.summary.todayDeliveredCount} completed</small></article>
                <article><span>RECENT</span><strong>{money(combinedRecent)}</strong><small>loaded delivery history</small></article>
                <article><span>FOOD</span><strong>{money(foodHistory.summary.recentPayoutMinor)}</strong><small>{foodHistory.summary.deliveredCount} delivered</small></article>
                <article><span>PARCELS</span><strong>{money(parcelHistory.summary.recentPayoutMinor)}</strong><small>{parcelHistory.summary.deliveredCount} delivered</small></article>
              </section>
              <section className="go-v4-panel">
                <div className="go-v4-panel-head"><div><span className="go-v4-kicker">PAYOUT RAIL</span><h2>Wallet</h2></div><a href="http://localhost:3010">Open Pay →</a></div>
                <p className="go-v4-muted">Your earnings are paid to Wallet after verified delivery. Check the amount shown on each job and open Wallet to see your available balance.</p>
              </section>
            </>
          ) : null}

          {tab === "support" ? (
            <>
              <section className="go-v4-section-head"><div><span className="go-v4-kicker">COURIER SUPPORT</span><h1>How can we help?</h1><p>Courier, parcel, payment and delivery problems route into the same Operations support desk.</p></div></section>
              <div className="go-v4-support-grid">
                <section className="go-v4-panel">
                  <div className="go-v4-panel-head"><div><span className="go-v4-kicker">CONTACT OPERATIONS</span><h2>Open a case</h2></div></div>
                  <form className="go-v4-form" onSubmit={createSupportCase}>
                    <label>Area<select value={supportForm.category} onChange={(e)=>setSupportForm(v=>({...v,category:e.target.value}))}><option>GO</option><option>LOGISTICS</option><option>DELIVERY</option><option>PAYMENT</option><option>ACCOUNT</option><option>OTHER</option></select></label>
                    <label className="wide">Subject<input required value={supportForm.subject} onChange={(e)=>setSupportForm(v=>({...v,subject:e.target.value}))}/></label>
                    <label className="wide">Detail<textarea required value={supportForm.description} onChange={(e)=>setSupportForm(v=>({...v,description:e.target.value}))}/></label>
                    <button className="go-v4-primary" disabled={busy==="support"}>{busy==="support"?"Opening…":"Open support case"}</button>
                  </form>
                </section>
                <section className="go-v4-panel">
                  <div className="go-v4-panel-head"><div><span className="go-v4-kicker">CASE INBOX</span><h2>Recent Go cases</h2></div></div>
                  <div className="go-v4-case-list">
                    {supportCases.length ? supportCases.map((item)=><article key={item.id}><div><strong>{item.subject}</strong><small>{item.category} · {new Date(item.lastActivityAt).toLocaleString("en-NG")}</small></div><span>{label(item.status)}</span></article>) : <div className="go-v4-empty">No Go support cases.</div>}
                  </div>
                </section>
              </div>
            </>
          ) : null}

          {tab === "profile" ? (
            <>
              <section className="go-v4-section-head"><div><span className="go-v4-kicker">GO PROFILE</span><h1>Your courier profile.</h1></div></section>
              <section className="go-v4-profile-grid">
                <article><span>COURIER ACCESS</span><strong>{courierAuthorized ? "ACTIVE" : "NOT ASSIGNED"}</strong><small>BazID logistics.courier scope</small></article>
                <article><span>REGION</span><strong>{capabilities?.region ?? "—"}</strong><small>Platform operating region</small></article>
                <article><span>CURRENCY</span><strong>{capabilities?.currency ?? "—"}</strong><small>Logistics quote currency</small></article>
                <article><span>YOUR EARNINGS</span><strong>{money(combinedRecent)}</strong><small>Recent courier payouts</small></article>
                <article><span>PICKUP RADIUS</span><strong>{Math.round((capabilities?.maxCourierPickupDistanceMeters ?? 0)/1000)} km</strong><small>Maximum parcel offer radius</small></article>
                <article><span>PAYMENT</span><strong>{capabilities?.advancePaymentRequired ? "PAID BEFORE DISPATCH" : "OPTIONAL"}</strong><small>Funded before dispatch</small></article>
              </section>
            </>
          ) : null}
        </main>
      </div>
    </div>
  );
}

// Bazaara approved courier UI entry v1
import ApprovedCourierApp from './courier-ui/CourierApp';
export default ApprovedCourierApp;
