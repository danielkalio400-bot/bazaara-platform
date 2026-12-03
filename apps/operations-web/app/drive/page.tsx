"use client";
import DriveVisualScope from "../../../../packages/management-console/src/DriveVisualScope";
import AssistanceManagement from "./AssistanceManagement";
import DutyManagement from "./DutyManagement";
import IncidentTriage from './IncidentTriage';

import { useCallback, useEffect, useState } from "react";
import { createApiClient } from "../../lib/operations-api";
import { money, OpsShell } from "../components/OpsShell";
import TripMonitor from "./TripMonitor";
import { ConsoleIcon } from "../../../../packages/management-console/src/ConsoleIcon";
import LaunchStatus from "./LaunchStatus";
import DriverVerificationReview from "./DriverVerificationReview";
import { DispatchPanel, RiderDirectory } from "./WorkspacePanels";
import ServiceAreas from "./ServiceAreas";
import { WebsiteManagement } from "./website/WebsiteManagement";
import PoolManagement from './PoolManagement';
import PreviousDriversDayManagement from './PreviousDriversDayManagement';
import DriversDayManagement from './DriversDayManagement';
import CampaignManagement from "./CampaignManagement";
import CostumeCentres from "./CostumeCentres";
import SeasonalSchedules from "./SeasonalSchedules";
import SeasonalAudioManagement from "./SeasonalAudioManagement";
import styles from "./workspace.module.css";

const API =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000";

const api = createApiClient({
  baseUrl: API,
  credentials: "include",
});

type RideRow = {
  ride: {
    id: string;
    status: string;
    fareFundingStatus: string;
    fundedAmountMinor: number;
    searchRadiusMeters: number;
    createdAt: string;
  };
  pricing: {
    rideClass: string;
    totalMinor: number;
    currency: string;
    fuelIndexBps: number;
    pricingRuleVersion: string;
  };
  penalties: Array<{
    type: string;
    amountMinor: number;
    rateBps: number;
  }>;
};

type DriverRow = {
  profile: {
    userId: string;
    approvalStatus: string;
    availability: string;
    walletBalanceMinor: number;
    platformDebtMinor: number;
    maxPickupDistanceMeters: number;
    maxPickupEtaSeconds: number;
    lastLocationAt: string | null;
  };
  vehicles: Array<{
    id: string;
    make: string;
    model: string;
    plateNumber: string;
    status: string;
  }>;
  documents: Array<{
    id: string;
    type: string;
    status: string;
    expiresAt: string | null;
  }>;
};

type Fuel = {
  id: string;
  priceMinorPerLitre: number;
  indexBps: number;
  source: string;
  status: string;
  metadata: { evidenceUrl?: string; submittedByUserId?: string; approvedByUserId?: string } | null;
  effectiveFrom: string;
};

type DriveFinance = {
  currency: string;
  driverOutstandingMinor: number;
  platformDebtMinor: number;
  heldRiderFareMinor: number;
  heldRiderFareCount: number;
  paidToWalletMinor: number;
  completedPayoutCount: number;
  reconciliationIssueCount: number;
};

const sections = [
  ["overview", "Overview"], ["riders", "Riders"], ["drivers", "Drivers"], ["vehicles", "Vehicles"],
  ["rides", "Rides"], ["regions", "Regions"], ["finance", "Finance"], ["security", "Security"],
  ["website", "Website"], ["reports", "Reports"], ["settings", "Settings"],
] as const;
type Section = (typeof sections)[number][0];

export default function DriveOperations() {
  const [section, setSection] = useState<Section>("overview");
  const [driverPanel, setDriverPanel] = useState<"applications"|"fleet">("applications");
  const [financePanel, setFinancePanel] = useState<"finance"|"fuel">("finance");
  const [focusedDriver, setFocusedDriver] = useState("");
  const [driverQuery, setDriverQuery] = useState("");
  const [suspensionReasons, setSuspensionReasons] = useState<Record<string,string>>({});
  const view = section === "drivers" ? driverPanel === "fleet" ? "fleet" : "applications"
    : section === "vehicles" ? "fleet" : section === "finance" ? financePanel : section;
  const [rides, setRides] = useState<RideRow[]>([]);
  const [drivers, setDrivers] = useState<DriverRow[]>([]);
  const [fuels, setFuels] = useState<Fuel[]>([]);
  const [finance, setFinance] = useState<DriveFinance | null>(null);
  const [rideStatus, setRideStatus] = useState("");
  const [driverStatus, setDriverStatus] = useState("");
  const [focusRideId, setFocusRideId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [price, setPrice] = useState("");
  const [reference, setReference] = useState("");
  const [source, setSource] = useState("");
  const [evidenceUrl, setEvidenceUrl] = useState("");

  const load = useCallback(async (signal?: AbortSignal) => {
    setError("");
    const options = { signal, cache: "no-store" } as const;
    try {
      if (view === "rides") {
        const result = await api.get<{ rides: RideRow[] }>("/v1/admin/drive/rides", {
          ...options, query: { status: rideStatus || undefined, rideId: focusRideId || undefined },
        });
        if (!signal?.aborted) setRides(result.rides);
      } else if (view === "fleet") {
        const result = await api.get<{ drivers: DriverRow[] }>("/v1/admin/drive/drivers", {
          ...options, query: { status: driverStatus || undefined },
        });
        if (!signal?.aborted) setDrivers(result.drivers);
      } else if (view === "fuel") {
        const result = await api.get<{ prices: Fuel[] }>("/v1/admin/drive/fuel-prices", options);
        if (!signal?.aborted) setFuels(result.prices);
      } else if (view === "finance") {
        const result = await api.get<{ finance: DriveFinance }>("/v1/admin/drive/finance", options);
        if (!signal?.aborted) setFinance(result.finance);
      }
    } catch (cause) {
      if (!signal?.aborted) setError(cause instanceof Error ? cause.message : "Could not load Drive Operations");
    }
  }, [view, driverStatus, focusRideId, rideStatus]);

  useEffect(() => {
    const request = new AbortController();
    void load(request.signal);
    return () => request.abort();
  }, [load]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const rideId = params.get("rideId");
    const target = sections.find(([id]) => id === params.get("section"));
    if (rideId) { setFocusRideId(rideId); setSection("rides"); }
    else if (target) setSection(target[0]);
  }, []);

  function navigate(target: Section, rideId = "") {
    setError("");
    setNotice("");
    setSection(target);
    setFocusRideId(rideId);
    if (target === "drivers") setFocusedDriver("");
    const url = new URL(window.location.href);
    url.searchParams.set("section", target);
    if (rideId) url.searchParams.set("rideId", rideId);
    else url.searchParams.delete("rideId");
    window.history.replaceState(null, "", url);
  }

  const openRide = (id: string) => { setRideStatus(""); navigate("rides", id); };
  function openDriver(id: string) {
    navigate("drivers");
    setFocusedDriver(id);
    setDriverPanel("applications");
  }

  async function patch(
    url: string,
    body: unknown,
    message: string,
  ) {
    setBusy(url);
    try {
      const result = await api.patch<{ actionState?: "COMPLETED" | "ALREADY_DONE" }>(url, body);
      setNotice(result.actionState === "ALREADY_DONE" ? "✓ No change needed — that Drive status was already applied on the server." : message);
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Update failed",
      );
    } finally {
      setBusy("");
    }
  }

  async function updateFuel() {
    setBusy("fuel");
    try {
      await api.post("/v1/admin/drive/fuel-prices", {
        priceMinorPerLitre: Math.round(Number(price) * 100),
        referencePriceMinorPerLitre: reference
          ? Math.round(Number(reference) * 100)
          : undefined,
        source,
        evidenceUrl,
      });
      setNotice("Fuel evidence submitted for review. A different authorized operator must approve it before it affects future fares.");
      setPrice("");
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Fuel update failed",
      );
    } finally {
      setBusy("");
    }
  }

  async function approveFuel(id: string) {
    setBusy(`approve:${id}`);
    setError("");
    try {
      await api.post(`/v1/admin/drive/fuel-prices/${encodeURIComponent(id)}/approve`, {});
      setNotice("Fuel publication approved. It applies only while current and only to new quotes.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not approve fuel publication");
    } finally { setBusy(""); }
  }

  return (
    <OpsShell active="/drive">
      <DriveVisualScope><main data-motion-quiet={section === "security" ? "true" : undefined} className="ops-v31-main">
        <div className={styles.workspace} data-overview={section === "overview"}>
          <aside className={styles.navigation}><strong className={styles.brand}><ConsoleIcon name="transport" size={22}/> Drive Operations</strong>
            <nav aria-label="Drive sections">{sections.map(([id, label]) => (
              <button key={id} type="button" aria-current={section === id ? "page" : undefined} onClick={() => navigate(id)}>{label}</button>
            ))}</nav>
          </aside>
          <div className={styles.content}>
            <header className={styles.header} data-drive-brand-title><h1>{section === "overview" ? "Drive" : sections.find(([id]) => id === section)?.[1]}</h1><p>Transport Operations</p></header>
        {error ? <div className="ops-v31-alert" role="alert">{error}</div> : null}
        {notice ? <div className="ops-v31-notice" role="status">{notice}</div> : null}
        {section === "drivers" && <div className={styles.actions}>
          <button type="button" aria-pressed={driverPanel === "applications"} onClick={() => { setDriverPanel("applications"); setFocusedDriver(""); }}>Applications</button>
          <button type="button" aria-pressed={driverPanel === "fleet"} onClick={() => setDriverPanel("fleet")}>Driver directory</button>
        </div>}
        {section === "finance" && <div className={styles.actions}>
          <button type="button" aria-pressed={financePanel === "finance"} onClick={() => setFinancePanel("finance")}>Wallet settlement</button>
          <button type="button" aria-pressed={financePanel === "fuel"} onClick={() => setFinancePanel("fuel")}>Fuel pricing</button>
        </div>}
        {view === "applications" && <DriverVerificationReview key={focusedDriver} driverId={focusedDriver || undefined}/>}
        {section === "overview" && <div className={styles.overview}>
          <DispatchPanel mode="overview" onTrip={openRide}/>
          <section className={styles.card}><h2><ConsoleIcon name="work"/> Quick actions</h2>
            <div className={styles.overviewActions}>
              <button type="button" onClick={() => { setDriverPanel("applications"); navigate("drivers"); }}><ConsoleIcon name="identity"/> Verification queue</button>
              <button type="button" onClick={() => navigate("vehicles")}><ConsoleIcon name="transport"/> Vehicle compliance</button>
              <button type="button" onClick={() => navigate("rides")}><ConsoleIcon name="monitor"/> Trip monitor</button>
              <button type="button" onClick={() => navigate("security")}><ConsoleIcon name="service"/> Incidents</button>
            </div>
          </section>
          <LaunchStatus />
        </div>}
        {section === "riders" && <RiderDirectory onTrip={openRide}/>}
        {section === "regions" && <><LaunchStatus /><ServiceAreas /></>}
        {section === "reports" && <><DispatchPanel mode="reports" onTrip={openRide}/><section className={styles.card}><h2>Financial and safety reports</h2><div className={styles.actions}><a href="/pay">Wallet and settlement reports</a><a href="/drive/safety-audio">Safety evidence</a><a href="/reports">Operations reports</a></div></section></>}
        {section === "security" && <section className={styles.card}><IncidentTriage/><h2>Incidents and evidence</h2><div className={styles.actions}><a href="/drive/safety-audio">Trip safety audio</a><a href="/support?category=DRIVE">Drive support and incidents</a><a href="/risk">Risk and fraud review</a><a href="/audit">Operations audit history</a></div></section>}
        {section === "website" && <><section className={styles.card}><WebsiteManagement /></section><section className={styles.card}><SeasonalSchedules /></section><section className={styles.card}><SeasonalAudioManagement /></section><section className={styles.card}><CostumeCentres /></section><section className={styles.card}><CampaignManagement /></section><section className={styles.card}><DriversDayManagement /><details><summary>Earlier Drivers’ Day programmes and nominations</summary><PreviousDriversDayManagement /></details></section><section className={styles.card}><PoolManagement /></section></>}
        {section === "settings" && <section className={styles.card}><DutyManagement/><AssistanceManagement/><h2>Policies and programs</h2><div className={styles.actions}><a href="/drive-review">Trip and regional policy review</a><a href="/drive/programs">Photo reviews, Plus and promotions</a><a href="/access">Operations access</a></div></section>}
        {section === "rides" && <DispatchPanel mode="rides" onTrip={openRide}/>}

        {view === "rides" ? (
          <section className="ops-v31-panel">
            {focusRideId && <>
              <div className="ops-v11-focus-banner">
                <div><span className="ops-v31-kicker">TRIP REFERENCE</span><strong>{focusRideId}</strong></div>
                <div>
                  <a href={`/support?q=${encodeURIComponent(focusRideId)}&category=DRIVE`}>Support cases</a>
                  <a href={`/pay?rideId=${encodeURIComponent(focusRideId)}`}>Finance</a>
                  <a href={`/drive/safety-audio?rideId=${encodeURIComponent(focusRideId)}`}>Safety audio</a>
                  <button type="button" onClick={() => navigate("rides")}>All rides</button>
                </div>
              </div>
              <TripMonitor key={focusRideId} rideId={focusRideId}/>
            </>}
            <div className="ops-v31-section-head">
              <div>
                <span className="ops-v31-kicker">RIDE NETWORK</span>
                <h2>Dispatch and funding state</h2>
              </div>
              <select
                className="ops-v33-select"
                value={rideStatus}
                onChange={(event) => setRideStatus(event.target.value)}
              >
                <option value="">All statuses</option>
                {[
                  "REQUESTED",
                  "MATCHING",
                  "DRIVER_ASSIGNED",
                  "DRIVER_ARRIVING",
                  "DRIVER_ARRIVED",
                  "WAITING",
                  "IN_PROGRESS",
                  "COMPLETED",
                  "CANCELLED",
                ].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </div>

            <div className="ops-v32-table-wrap">
              <table className="ops-v32-table">
                <thead>
                  <tr>
                    <th>Ride</th>
                    <th>State</th>
                    <th>Class</th>
                    <th>Fare</th>
                    <th>Funding</th>
                    <th>Search</th>
                    <th>Penalty</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rides.map((row) => (
                    <tr key={row.ride.id}>
                      <td>
                        <strong>{row.ride.id.slice(0, 10)}</strong>
                        <small>
                          {new Date(
                            row.ride.createdAt,
                          ).toLocaleString("en-NG")}
                        </small>
                      </td>
                      <td>
                        <span className="ops-v31-soft-chip">
                          {row.ride.status}
                        </span>
                      </td>
                      <td>{row.pricing.rideClass}</td>
                      <td>
                        <strong>
                          {money(
                            row.pricing.totalMinor,
                            row.pricing.currency,
                          )}
                        </strong>
                        <small>
                          fuel{" "}
                          {(row.pricing.fuelIndexBps / 100).toFixed(1)}%
                        </small>
                      </td>
                      <td>
                        {row.ride.fareFundingStatus}
                        <small>
                          {money(
                            row.ride.fundedAmountMinor,
                            row.pricing.currency,
                          )}
                        </small>
                      </td>
                      <td>
                        {(row.ride.searchRadiusMeters / 1000).toFixed(1)} km
                      </td>
                      <td>
                        {row.penalties.length
                          ? row.penalties
                              .map(
                                (penalty) =>
                                  `${penalty.type} ${penalty.rateBps / 100}%`,
                              )
                              .join(", ")
                          : "—"}
                      </td>
                      <td><div className="ops-v11-row-links"><button type="button" onClick={() => openRide(row.ride.id)}>Trip details</button><a href={`/support?q=${encodeURIComponent(row.ride.id)}&category=DRIVE`}>Support</a><a href={`/pay?rideId=${encodeURIComponent(row.ride.id)}`}>Finance</a></div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        {view === "fleet" ? (
          <section className="ops-v31-panel">
            <div className="ops-v31-section-head">
              <div>
                <span className="ops-v31-kicker">DRIVER COMPLIANCE</span>
                <h2>{section === "vehicles" ? "Registered vehicles" : "People, vehicles and documents"}</h2>
                <label>Search directory <input type="search" placeholder="Driver ID, make, model or plate" value={driverQuery} onChange={event => setDriverQuery(event.target.value)} /></label>
              </div>
              <select
                className="ops-v33-select"
                value={driverStatus}
                onChange={(event) => setDriverStatus(event.target.value)}
              >
                <option value="">All approvals</option>
                <option value="PENDING">Pending</option>
                <option value="APPROVED">Approved</option>
                <option value="SUSPENDED">Suspended</option>
                <option value="REJECTED">Rejected</option>
              </select>
            </div>

            <div className="ops-v33-driver-grid">
              {drivers.filter(driver => [driver.profile.userId, ...driver.vehicles.flatMap(vehicle => [vehicle.make, vehicle.model, vehicle.plateNumber])].join(" ").toLowerCase().includes(driverQuery.trim().toLowerCase()))
                .filter(driver => section !== "vehicles" || driver.vehicles.length > 0).map((driver) => {
                const vehicle = driver.vehicles[0];

                return (
                  <article key={driver.profile.userId}>
                    <div className="ops-v33-card-head">
                      <div>
                        <span className="ops-v31-soft-chip">
                          {driver.profile.approvalStatus}
                        </span>
                        <h3>{driver.profile.userId.slice(0, 12)}</h3>
                        <small>
                          {driver.profile.availability} ·{" "}
                          {Math.round(
                            driver.profile.maxPickupDistanceMeters / 1000,
                          )}{" "}
                          km max pickup
                        </small>
                      </div>
                      <strong>
                        {money(driver.profile.walletBalanceMinor)}
                      </strong>
                    </div>

                    <div className="ops-v33-driver-vehicle">
                      <span>VEHICLE</span>
                      <strong>
                        {vehicle
                          ? `${vehicle.make} ${vehicle.model}`
                          : "No vehicle"}
                      </strong>
                      <small>
                        {vehicle
                          ? `${vehicle.plateNumber} · ${vehicle.status}`
                          : "Driver cannot be approved yet"}
                      </small>
                    </div>

                    <div className="ops-v33-doc-list">
                      {driver.documents.map((document) => (
                        <div key={document.id}>
                          <span>
                            <strong>{document.type}</strong>
                            <small>
                              {document.status}
                              {document.expiresAt
                                ? ` · expires ${new Date(
                                    document.expiresAt,
                                  ).toLocaleDateString("en-NG")}`
                                : ""}
                            </small>
                          </span>

                        </div>
                      ))}
                    </div>

                    <div className="ops-v33-row-actions">
                      <button type="button" className="ops-v33-primary" onClick={() => openDriver(driver.profile.userId)}>Review documents and face check</button>
                      {section === "drivers" && driver.profile.approvalStatus !== "SUSPENDED" && <details>
                        <summary>Suspend driver</summary>
                        <label>Reason<input minLength={10} maxLength={500} value={suspensionReasons[driver.profile.userId] ?? ""} onChange={event => setSuspensionReasons(current => ({ ...current, [driver.profile.userId]: event.target.value }))} /></label>
                        <button type="button" disabled={Boolean(busy) || (suspensionReasons[driver.profile.userId] ?? "").trim().length < 10}
                          onClick={() => void patch(`/v1/admin/drive/drivers/${driver.profile.userId}`, { approvalStatus: "SUSPENDED", note: suspensionReasons[driver.profile.userId] }, "Driver suspended.")}>Confirm suspension</button>
                      </details>}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ) : null}

        {view === "finance" ? (
          <div className="ops-v31-dashboard-grid">
            <section className="ops-v31-panel">
              <div className="ops-v31-section-head"><div><span className="ops-v31-kicker">DRIVE + WALLET</span><h2>Settlement health</h2></div><a className="ops-v33-primary" href={focusRideId ? `/pay?rideId=${encodeURIComponent(focusRideId)}` : "/pay"}>Open Finance Operations</a></div>
              {finance ? <div className="ops-v33-detail-summary">
                <div><span>DRIVER OUTSTANDING</span><strong>{money(finance.driverOutstandingMinor, finance.currency)}</strong><small>earned but not moved to Wallet</small></div>
                <div><span>RIDER FARE ESCROW</span><strong>{money(finance.heldRiderFareMinor, finance.currency)}</strong><small>{finance.heldRiderFareCount} active holds</small></div>
                <div><span>PAID TO WALLET</span><strong>{money(finance.paidToWalletMinor, finance.currency)}</strong><small>{finance.completedPayoutCount} completed payouts</small></div>
                <div><span>RECONCILIATION</span><strong>{finance.reconciliationIssueCount}</strong><small>profile / ledger exceptions</small></div>
                <div><span>PLATFORM DEBT</span><strong>{money(finance.platformDebtMinor, finance.currency)}</strong><small>driver-side debt</small></div>
              </div> : <div className="ops-v33-policy-note"><strong>Finance permission required</strong><span>Mobility staff can operate rides and compliance without being granted payout visibility. Finance Operations owns money-level reconciliation.</span></div>}
            </section>
            <aside className="ops-v31-panel"><span className="ops-v31-kicker">CONTROL BOUNDARY</span><h2>Separated permissions</h2><p className="ops-v33-muted">Ride dispatch, vehicle approval and mobility enforcement remain under mobility/order permissions. Driver payout and reconciliation require payment.read / payout.manage.</p><div className="ops-v33-regulatory-strip"><div><strong>Fare hold</strong><span>Rider Wallet → Drive escrow</span></div><div><strong>Ride settle</strong><span>Escrow → platform + driver liability</span></div><div><strong>Payout</strong><span>Driver liability → BAZAARA Wallet</span></div><div><strong>Bank</strong><span>Wallet → regulated payout provider</span></div></div></aside>
          </div>
        ) : null}

        {view === "fuel" ? (
          <div className="ops-v31-dashboard-grid">
            <section className="ops-v31-panel">
              <div className="ops-v31-section-head">
                <div>
                  <span className="ops-v31-kicker">FUEL REGULATION</span>
                  <h2>Fuel evidence and approvals</h2>
                  <p>Submitted evidence must be reviewed by a second operator. Missing or stale approvals are not applied to new fares.</p>
                </div>
              </div>

              <div className="ops-v32-table-wrap">
                <table className="ops-v32-table">
                  <thead>
                    <tr>
                      <th>Effective</th>
                      <th>Pump price</th>
                      <th>Index</th>
                      <th>Source</th>
                      <th>Review</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fuels.map((fuel) => (
                      <tr key={fuel.id}>
                        <td>
                          {new Date(
                            fuel.effectiveFrom,
                          ).toLocaleString("en-NG")}
                        </td>
                        <td>
                          ₦{(fuel.priceMinorPerLitre / 100).toFixed(0)}/L
                        </td>
                        <td>
                          {(fuel.indexBps / 100).toFixed(1)}%
                        </td>
                        <td>{fuel.metadata?.evidenceUrl ? <a href={fuel.metadata.evidenceUrl} target="_blank" rel="noopener noreferrer">{fuel.source} ↗</a> : fuel.source}</td>
                        <td>{fuel.status === "PENDING" ? <button type="button" disabled={Boolean(busy)} onClick={() => void approveFuel(fuel.id)}>{busy === `approve:${fuel.id}` ? "Reviewing…" : "Approve (second reviewer)"}</button> : fuel.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <aside className="ops-v31-panel">
              <div className="ops-v31-section-head">
                <div>
                  <span className="ops-v31-kicker">NEW INDEX</span>
                  <h2>Submit fuel evidence</h2>
                </div>
              </div>

              <div className="ops-v33-form">
                <label>
                  Pump price ₦/L
                  <input
                    value={price}
                    onChange={(event) => setPrice(event.target.value)}
                  />
                </label>
                <label>
                  Reference ₦/L
                  <input
                    value={reference}
                    onChange={(event) =>
                      setReference(event.target.value)
                    }
                  />
                </label>
                <label>
                  Source
                  <input
                    value={source}
                    onChange={(event) => setSource(event.target.value)}
                  />
                </label>
                <label>
                  Public HTTPS evidence URL
                  <input type="url" required placeholder="https://official-or-verifiable-source/..." value={evidenceUrl} onChange={(event) => setEvidenceUrl(event.target.value)} />
                </label>
                <p>Commercial policy: 30% fare fuel exposure, a 12% adjustment cap, and a 7-day freshness window. These values are BAZAARA policies, not statutory prices.</p>
                <button
                  className="ops-v33-primary"
                  disabled={busy === "fuel" || !evidenceUrl.startsWith("https://") || !source.trim() || !(Number(price) > 0)}
                  onClick={() => void updateFuel()}
                >
                  {busy === "fuel" ? "Submitting…" : "Submit for approval"}
                </button>
              </div>
            </aside>
          </div>
        ) : null}
          </div>
        </div>
      </main></DriveVisualScope>
    </OpsShell>
  );
}
