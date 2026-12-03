"use client";

import { type ChangeEvent, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ProductCard } from "../../components/product-card";
import { ShoppingHeader } from "../../components/shopping-header";
import type { MoneyProduct } from "../../lib/shopping";
/* BAZAARA_PLATFORM_SYNC_LOADERS_V1 */
import {useSyncGuard, useSyncReload} from "../../../../packages/platform-sync/src/react";
/* BAZAARA_PLATFORM_SYNC_EFFECTS_V1 */
import {useSyncEffect} from "../../../../packages/platform-sync/src/react";




const API = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000").replace(/\/$/, "");

type Facet = { slug: string; name: string; count: number };
type SearchPayload = {
  products: MoneyProduct[];
  pagination: { page: number; limit: number; total: number; pages: number };
  facets: { brands: Facet[]; categories: Facet[]; sellers: Facet[]; materials: Facet[]; fulfillment: Facet[] };
  query: { original: string | null; effective: string | null; alternative: string | null; recovered: boolean };
};
type InitialParams = Record<string, string | undefined>;
type SortValue = "featured" | "newest" | "rating_desc" | "price_asc" | "price_desc";

const sorts: Array<{ value: SortValue; label: string }> = [
  { value: "featured", label: "Popularity" },
  { value: "newest", label: "New in" },
  { value: "rating_desc", label: "Best rating" },
  { value: "price_asc", label: "Lowest price" },
  { value: "price_desc", label: "Highest price" }
];

function clean(params: InitialParams) {
  return Object.fromEntries(Object.entries(params).filter(([, value]) => value != null && value !== "")) as Record<string, string>;
}

export function SearchResultsClient({ initialParams }: { initialParams: InitialParams }) {
const __bzEffectGuard0=useSyncGuard();

const __bzSyncGuard0=useSyncGuard();
useSyncReload(()=>load(),["commerce.catalog"],{...({}),onAccessLost:()=>{__bzEffectGuard0();__bzSyncGuard0();setPayload(null);setPopular([]);setRecent([]);setPriceError('Your access changed. Sign in again or contact an authorized administrator.');}});

  const [params, setParams] = useState<Record<string, string>>(() => ({ ...clean(initialParams), vertical: "SHOPPING" }));
  const [payload, setPayload] = useState<SearchPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [popular, setPopular] = useState<Array<{ query: string; count: number }>>([]);
  const [recent, setRecent] = useState<Array<{ query: string }>>([]);
  const [minPriceDraft, setMinPriceDraft] = useState(initialParams.minPriceMinor ? String(Number(initialParams.minPriceMinor) / 100) : "");
  const [maxPriceDraft, setMaxPriceDraft] = useState(initialParams.maxPriceMinor ? String(Number(initialParams.maxPriceMinor) / 100) : "");
  const [priceError, setPriceError] = useState("");

  const queryString = useMemo(() => {
    const out = new URLSearchParams({ ...params, vertical: "SHOPPING" });
    if (!out.has("sort")) out.set("sort", "featured");
    if (!out.has("limit")) out.set("limit", "24");
    return out.toString();
  }, [params]);

  const load = useCallback(async (signal?: AbortSignal) => {
const __bzSyncCurrent0=__bzSyncGuard0();

    ((value:Parameters<typeof setLoading>[0])=>__bzSyncCurrent0()?setLoading(value):undefined)(true);
    ((value:Parameters<typeof setError>[0])=>__bzSyncCurrent0()?setError(value):undefined)("");
    try {
      const response = await fetch(`${API}/v1/shopping/search?${queryString}`, { credentials: "include", cache: "no-store", signal });
      const body = await response.json().catch(() => null) as (SearchPayload & { error?: { message?: string } }) | null;
      if (!response.ok || !body) throw new Error(body?.error?.message ?? "Search is temporarily unavailable");
      if (!signal?.aborted) ((value:Parameters<typeof setPayload>[0])=>__bzSyncCurrent0()?setPayload(value):undefined)(body);
    } catch (cause) {
      if (signal?.aborted || (cause instanceof DOMException && cause.name === "AbortError")) return;
      ((value:Parameters<typeof setError>[0])=>__bzSyncCurrent0()?setError(value):undefined)(cause instanceof Error ? cause.message : "Search is temporarily unavailable");
      ((value:Parameters<typeof setPayload>[0])=>__bzSyncCurrent0()?setPayload(value):undefined)(null);
    } finally {
      if (!signal?.aborted) ((value:Parameters<typeof setLoading>[0])=>__bzSyncCurrent0()?setLoading(value):undefined)(false);
    }
  }, [queryString]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useSyncEffect(() => {
const __bzEffectCurrent0=__bzEffectGuard0();

    if (params.q) return;
    const controller = new AbortController();
    void fetch(`${API}/v1/shopping/search/popular?limit=8`, { cache: "no-store", signal: controller.signal })
      .then((r) => r.ok ? r.json() : { searches: [] })
      .then((body: { searches?: Array<{ query: string; count: number }> }) => { if (!controller.signal.aborted) ((value:Parameters<typeof setPopular>[0])=>__bzEffectCurrent0()?setPopular(value):undefined)(body.searches ?? []); })
      .catch((cause) => { if (!(cause instanceof DOMException && cause.name === "AbortError")) ((value:Parameters<typeof setPopular>[0])=>__bzEffectCurrent0()?setPopular(value):undefined)([]); });
    void fetch(`${API}/v1/shopping/search/recent?limit=8`, { cache: "no-store", credentials: "include", signal: controller.signal })
      .then((r) => r.ok ? r.json() : { searches: [] })
      .then((body: { searches?: Array<{ query: string }> }) => { if (!controller.signal.aborted) ((value:Parameters<typeof setRecent>[0])=>__bzEffectCurrent0()?setRecent(value):undefined)(body.searches ?? []); })
      .catch((cause) => { if (!(cause instanceof DOMException && cause.name === "AbortError")) ((value:Parameters<typeof setRecent>[0])=>__bzEffectCurrent0()?setRecent(value):undefined)([]); });
    return () => controller.abort();
  }, [params.q],["account","commerce.orders","commerce.catalog","commerce.account","wallet","notifications","support"],{...({}),onAccessLost:()=>{__bzEffectGuard0();__bzSyncGuard0();setPayload(null);setPopular([]);setRecent([]);setPriceError('Your access changed. Sign in again or contact an authorized administrator.');}});

  // Keep back/forward navigation consistent with the visible search state.
  useEffect(() => {
    const onPopState = () => setParams({ ...Object.fromEntries(new URLSearchParams(window.location.search)), vertical: "SHOPPING" });
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    setMinPriceDraft(params.minPriceMinor ? String(Number(params.minPriceMinor) / 100) : "");
    setMaxPriceDraft(params.maxPriceMinor ? String(Number(params.maxPriceMinor) / 100) : "");
  }, [params.minPriceMinor, params.maxPriceMinor]);

  function navigate(next: Record<string, string>) {
    const normalized = { ...clean(next), vertical: "SHOPPING" };
    setParams(normalized);
    const url = new URL(window.location.href);
    url.search = new URLSearchParams(normalized).toString();
    window.history.pushState({}, "", url);
  }

  function setFilter(name: string, value: string) {
    navigate({ ...params, [name]: value, page: "1" });
  }

  function applyPriceFilters() {
    const parse = (draft: string) => {
      const normalized = draft.replaceAll(",", "").trim();
      if (!normalized) return undefined;
      const naira = Number(normalized);
      if (!/^\d+(?:\.\d{1,2})?$/.test(normalized) || !Number.isFinite(naira) || naira > 100_000_000) return null;
      return String(Math.round(naira * 100));
    };
    const min = parse(minPriceDraft);
    const max = parse(maxPriceDraft);
    if (min === null || max === null) { setPriceError("Enter a valid naira amount (up to ₦100m)."); return; }
    if (min && max && Number(min) > Number(max)) { setPriceError("Minimum price must not exceed maximum price."); return; }
    setPriceError("");
    navigate({ ...params, minPriceMinor: min ?? "", maxPriceMinor: max ?? "", page: "1" });
  }

  function clearFilters() {
    setPriceError("");
    setMinPriceDraft("");
    setMaxPriceDraft("");
    navigate({ ...(params.q ? { q: params.q } : {}), vertical: "SHOPPING" });
  }

  function selectChange(name: string) {
    return (event: ChangeEvent<HTMLSelectElement>) => setFilter(name, event.target.value);
  }

  const facets = payload?.facets;
  const total = payload?.pagination.total ?? 0;
  const page = payload?.pagination.page ?? Number(params.page ?? 1);
  const pages = payload?.pagination.pages ?? 1;

  return (
    <div className="shop-shell bz-search-results">
      <ShoppingHeader query={params.q ?? ""} />
      <main className="shop-main bz-search-results-main">
        <div className="bz-results-heading">
          <div>
            <span className="eyebrow">SHOPPING</span>
            <h1>{params.q ? `Results for “${params.q}”` : "All products"}</h1>
            <p>{loading ? "Searching…" : `${total.toLocaleString()} product${total === 1 ? "" : "s"}`}</p>
          </div>
          <label className="bz-sort-control">
            <span>Sort</span>
            <select value={(params.sort ?? "featured") as SortValue} onChange={selectChange("sort")}>
              {sorts.map((sort) => <option key={sort.value} value={sort.value}>{sort.label}</option>)}
            </select>
          </label>
        </div>

        {payload?.query.recovered && payload.query.alternative ? (
          <div className="bz-query-recovery">No exact matches for “{payload.query.original}”. Showing results for <strong>{payload.query.alternative}</strong>.</div>
        ) : null}

        {!params.q && (recent.length > 0 || popular.length > 0) ? (
          <section className="bz-search-discovery" aria-label="Search discovery">
            {recent.length ? <div><strong>Recent searches</strong><div>{recent.map((item) => <Link key={item.query} href={`/search-results?q=${encodeURIComponent(item.query)}`}>{item.query}</Link>)}</div></div> : null}
            {popular.length ? <div><strong>Popular searches</strong><div>{popular.map((item) => <Link key={item.query} href={`/search-results?q=${encodeURIComponent(item.query)}`}>{item.query}</Link>)}</div></div> : null}
          </section>
        ) : null}

        <nav className="v12-search-quick" aria-label="Quick product filters">
          <Link href="/deals">Current deals →</Link>
          <button type="button" onClick={() => setFilter("verifiedSeller", params.verifiedSeller === "true" ? "" : "true")} aria-pressed={params.verifiedSeller === "true"}>✓ Verified sellers</button>
          <button type="button" onClick={() => setFilter("inStock", params.inStock === "true" ? "" : "true")} aria-pressed={params.inStock === "true"}>◈ In stock</button>
          <button type="button" onClick={() => setFilter("minDiscountPercent", params.minDiscountPercent ? "" : "20")} aria-pressed={Boolean(params.minDiscountPercent)}>✳ 20%+ deals</button>
        </nav>
        <div className="bz-results-layout">
          <aside className="bz-filter-panel" aria-label="Search filters">
            <div className="bz-filter-panel-head"><strong>Filters</strong><button type="button" onClick={clearFilters}>Clear</button></div>
            <label><span>Category</span><select value={params.category ?? ""} onChange={selectChange("category")}><option value="">All categories</option>{facets?.categories.map((item) => <option key={item.slug} value={item.slug}>{item.name} ({item.count})</option>)}</select></label>
            <label><span>Brand</span><select value={params.brand ?? ""} onChange={selectChange("brand")}><option value="">All brands</option>{facets?.brands.map((item) => <option key={item.slug} value={item.slug}>{item.name} ({item.count})</option>)}</select></label>
            <label><span>Seller</span><select value={params.seller ?? ""} onChange={selectChange("seller")}><option value="">All sellers</option>{facets?.sellers.map((item) => <option key={item.slug} value={item.slug}>{item.name} ({item.count})</option>)}</select></label>
            <label><span>Material</span><select value={params.material ?? ""} onChange={selectChange("material")}><option value="">All materials</option>{facets?.materials.map((item) => <option key={item.slug} value={item.slug}>{item.name} ({item.count})</option>)}</select></label>
            <label><span>Fulfillment</span><select value={params.fulfillment ?? ""} onChange={selectChange("fulfillment")}><option value="">Any method</option>{facets?.fulfillment.map((item) => <option key={item.slug} value={item.slug}>{item.name} ({item.count})</option>)}</select></label>
            <form className="bz-price-filter-form" onSubmit={(event) => { event.preventDefault(); applyPriceFilters(); }}>
              <div className="bz-filter-two">
                <label><span>Min price (₦)</span><input inputMode="decimal" type="text" value={minPriceDraft} onChange={(event) => setMinPriceDraft(event.target.value)} placeholder="0" aria-invalid={Boolean(priceError)} /></label>
                <label><span>Max price (₦)</span><input inputMode="decimal" type="text" value={maxPriceDraft} onChange={(event) => setMaxPriceDraft(event.target.value)} placeholder="Any" aria-invalid={Boolean(priceError)} /></label>
              </div>
              {priceError ? <span className="bz-price-filter-error" role="alert">{priceError}</span> : null}
              <button className="bz-apply-price" type="submit">Apply price range</button>
            </form>
            <label><span>Minimum discount</span><select value={params.minDiscountPercent ?? ""} onChange={selectChange("minDiscountPercent")}><option value="">Any discount</option><option value="10">10%+</option><option value="20">20%+</option><option value="30">30%+</option><option value="50">50%+</option></select></label>
            <label><span>Product rating</span><select value={params.minProductRating ?? ""} onChange={selectChange("minProductRating")}><option value="">Any rating</option><option value="4">4★ & up</option><option value="3">3★ & up</option><option value="2">2★ & up</option></select></label>
            <label><span>Seller score</span><select value={params.minSellerScore ?? ""} onChange={selectChange("minSellerScore")}><option value="">Any score</option><option value="90">90%+</option><option value="80">80%+</option><option value="70">70%+</option></select></label>
            <label className="bz-check"><input type="checkbox" checked={params.inStock === "true"} onChange={(event) => setFilter("inStock", event.target.checked ? "true" : "")} /><span>In stock only</span></label>
            <label className="bz-check"><input type="checkbox" checked={params.verifiedSeller === "true"} onChange={(event) => setFilter("verifiedSeller", event.target.checked ? "true" : "")} /><span>Verified sellers</span></label>
          </aside>

          <section className="bz-results-products" aria-live="polite">
            {loading ? <div className="shop-empty"><h2>Loading products…</h2><p>Applying your search and filters.</p></div> : null}
            {!loading && error ? <div className="shop-empty"><h2>Search could not load</h2><p>{error}</p><button type="button" className="primary-shop-button inline-button" onClick={() => void load()}>Try again</button></div> : null}
            {!loading && !error && payload?.products.length ? <div className="shopping-grid bz-product-grid bz-results-grid">{payload.products.map((product) => <ProductCard key={product.id} product={product} />)}</div> : null}
            {!loading && !error && payload && payload.products.length === 0 ? <div className="shop-empty"><h2>No matching products</h2><p>Try a broader search or remove one or more filters.</p><button type="button" className="primary-shop-button inline-button" onClick={clearFilters}>Clear filters</button></div> : null}
            {!loading && !error && total > 0 && pages > 1 ? <nav className="bz-pagination" aria-label="Search result pages"><button type="button" disabled={page <= 1} onClick={() => navigate({ ...params, page: String(page - 1) })}>Previous</button><span>Page {page} of {pages}</span><button type="button" disabled={page >= pages} onClick={() => navigate({ ...params, page: String(page + 1) })}>Next</button></nav> : null}
          </section>
        </div>
      </main>
    </div>
  );
}

/* BAZAARA_PLATFORM_SYNC_ACCESS_V1 */
