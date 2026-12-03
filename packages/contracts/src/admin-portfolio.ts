export const ADMIN_DIVISIONS = [
  { id: "commerce", name: "Commerce", apps: [
    { id: "shopping", name: "Shopping + Marketplace", icon: "commerce" },
    { id: "grocery", name: "Grocery", icon: "commerce" },
    { id: "food", name: "Food", icon: "service" },
  ] },
  { id: "transport", name: "Transport", apps: [
    { id: "drive", name: "Drive Rider", icon: "transport" },
    { id: "drive-driver", name: "Drive Driver", icon: "identity" },
    { id: "logistics", name: "Logistics", icon: "distribution" },
  ] },
  { id: "business", name: "Business", apps: [
    { id: "business", name: "Business", icon: "listings" },
    { id: "analytics", name: "Bazaara Analytics", icon: "reports" },
    { id: "premium-analytics", name: "Business Premium Analytics", icon: "reports" },
  ] },
  { id: "internal", name: "Internal", apps: [
    { id: "admin", name: "Admin", icon: "settings" },
    { id: "operations", name: "Operations", icon: "areas" },
  ] },
  { id: "core", name: "Core", apps: [
    { id: "bazid", name: "BazID", icon: "identity" },
    { id: "wallet", name: "Wallet", icon: "payments" },
    { id: "workspace", name: "Workspace", icon: "apps" },
    { id: "bmail", name: "BMail", icon: "service", reserved: true },
    { id: "bchat", name: "BChat", icon: "social", reserved: true },
    { id: "bsend", name: "BSend", icon: "distribution", reserved: true },
    { id: "bazcut", name: "BazCut", icon: "apps", reserved: true },
  ] },
] as const;

export type AdminDivision = (typeof ADMIN_DIVISIONS)[number];
export type AdminApplication = {
  id: string;
  name: string;
  icon: string;
  division: AdminDivision["id"];
  launchScope: "approved" | "reserved";
};

export const ADMIN_APPLICATIONS: readonly AdminApplication[] = ADMIN_DIVISIONS.flatMap(division =>
  Array.from<AdminDivision["apps"][number]>(division.apps).map(app => ({
    id: app.id,
    name: app.name,
    icon: app.icon,
    division: division.id,
    launchScope: "reserved" in app ? "reserved" : "approved",
  })),
);

export type CommerceDashboardRow = {
  appId: "shopping" | "grocery" | "food";
  orders: number;
  pendingOrders: number;
  cancelledOrders: number;
  failedPayments: number;
  deliveredOrders: number;
  grossMinor: string;
};

export type AdminDashboard = {
  checkedAt: string;
  range: { from: string; to: string; timezone: "Africa/Lagos" };
  commerce: CommerceDashboardRow[];
  accounts: {
    total: number;
    active: number;
    suspended: number;
    verified: number;
    newRegistrations: number;
    scope: { country: string | null; status: string | null };
  } | null;
};

export const ADMIN_WORKSPACE_GROUPS = {
  website: "website", announcement: "announcements", media: "media", development: "development",
  knowledge: "support/knowledge", commission: "food-commission-reviews", release: "deployments", policy: "policies", access: "staff/access-requests", incident: "monitoring/incidents",
} as const;
