const PORTAL = process.env.NEXT_PUBLIC_BAZAARA_BASE_URL ?? "http://localhost:3005";
const BAZID = process.env.NEXT_PUBLIC_BAZID_BASE_URL ?? "http://localhost:3004";
const APP_DESTINATIONS: Record<string, string> = { auto: process.env.NEXT_PUBLIC_AUTO_BASE_URL ?? "http://localhost:3056", workspace: process.env.NEXT_PUBLIC_WORKSPACE_ORIGIN ?? "http://localhost:3021", ecosystem: PORTAL, shopping: process.env.NEXT_PUBLIC_SHOPPING_BASE_URL ?? "http://localhost:3003", food: process.env.NEXT_PUBLIC_FOOD_BASE_URL ?? "http://localhost:3007", grocery: process.env.NEXT_PUBLIC_GROCERY_BASE_URL ?? "http://localhost:3006", business: process.env.NEXT_PUBLIC_BUSINESS_BASE_URL ?? "http://localhost:3001", operations: process.env.NEXT_PUBLIC_OPERATIONS_BASE_URL ?? "http://localhost:3002", go: process.env.NEXT_PUBLIC_LOGISTICS_BASE_URL ?? "http://localhost:3008", pay: process.env.NEXT_PUBLIC_PAY_BASE_URL ?? "http://localhost:3010", pharmacy: process.env.NEXT_PUBLIC_PHARMACY_BASE_URL ?? "http://localhost:3011", drive: process.env.NEXT_PUBLIC_DRIVE_BASE_URL ?? "http://localhost:3009", sport: process.env.NEXT_PUBLIC_SPORT_BASE_URL ?? "http://localhost:3012", search: process.env.NEXT_PUBLIC_SEARCH_BASE_URL ?? "http://localhost:3020" };
const ORIGINS = new Set((process.env.NEXT_PUBLIC_BAZID_RETURN_ORIGINS ?? Array.from({ length: 40 }, (_, index) => `http://localhost:${3000 + index}`).join(",")).split(",").map((value) => value.trim()));
const DRIVER = process.env.NEXT_PUBLIC_DRIVE_DRIVER_WEB_BASE_URL ??
  (process.env.NODE_ENV !== "production" ? "http://localhost:3057" : undefined);
if (DRIVER) APP_DESTINATIONS["drive-driver"] = DRIVER;
for (const base of [BAZID, ...Object.values(APP_DESTINATIONS)]) { try { ORIGINS.add(new URL(base).origin); } catch { /* Ignore invalid optional configuration. */ } }
export function safeBazIdReturnTo(value: string | null, from?: string | null) {
  if (!value) return from ? APP_DESTINATIONS[from.toLowerCase()] ?? "/" : "/";
  try { const url = new URL(value, BAZID); if (["http:", "https:"].includes(url.protocol) && ORIGINS.has(url.origin) && !url.username && !url.password) return value.startsWith("/") && !value.startsWith("//") ? `${url.pathname}${url.search}${url.hash}` : url.toString(); } catch { /* Invalid destinations fall back safely. */ }
  return "/";
}
