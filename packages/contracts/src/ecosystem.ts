export const LAUNCH_APPS = {
  website: "Bazaara website",
  bazid: "BazID",
  admin: "Admin",
  operations: "Operations",
  business: "Business",
  analytics: "Analytics",
  workspace: "Workspace",
  wallet: "Wallet",
  logistics: "Logistics",
  shopping: "Shopping and Marketplace",
  grocery: "Grocery",
  food: "Food",
  drive: "Drive Rider",
  "drive-driver": "Drive Driver",
  "drive-site": "Drive website",
} as const;

export type LaunchApp = keyof typeof LAUNCH_APPS;
export const LAUNCH_APP_IDS = Object.keys(LAUNCH_APPS) as [LaunchApp, ...LaunchApp[]];

export const APPEARANCE_PALETTES = {
  standard: null,
  gold: "#D5A840",
  rose: "#F18AAA",
  violet: "#A691F0",
  teal: "#52C6BE",
} as const;

export type AppearancePalette = keyof typeof APPEARANCE_PALETTES;
export const APPEARANCE_PALETTE_IDS = Object.keys(APPEARANCE_PALETTES) as [AppearancePalette, ...AppearancePalette[]];

export const NATIVE_ICON_VARIANTS = ["standard", "gold", "rose", "violet", "teal"] as const;
export type NativeIconVariant = (typeof NATIVE_ICON_VARIANTS)[number];

export type AppAppearance = { accent: string | null; iconAssetId?: string | null; nativeIconVariant?: NativeIconVariant; expiresAt: string | null } | null;

export type AppBootstrap = {
  appearance: AppAppearance;
  drive: { rider: string; rideApi: "/v1/drive/rides" };
};

export const APP_PROFILE_REFRESH_MS = 30_000;

export const SETTLEMENT_SOURCES = ["shopping", "grocery", "food", "logistics", "drive", "wallet", "business"] as const;
export type SettlementSource = (typeof SETTLEMENT_SOURCES)[number];

export type SettlementTrace = {
  source: SettlementSource;
  id: string;
  currency: string;
  amountMinor: string;
  status: string;
  paymentStatus: string;
  handoffVerifiedAt: string | null;
  logisticsJobIds: string[];
  ledger: Array<{ reference: string; kind: string; createdAt: string }>;
};
