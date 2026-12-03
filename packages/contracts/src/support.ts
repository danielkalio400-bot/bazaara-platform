export const supportApps = {
  shopping: ["SHP", "Shopping"], marketplace: ["MKT", "Marketplace"], grocery: ["GRC", "Grocery"],
  food: ["FOD", "Food"], drive: ["RDR", "Drive Rider"], "drive-driver": ["DRV", "Drive Driver"],
  logistics: ["LGT", "Logistics"], wallet: ["WLT", "Wallet"], business: ["BIZ", "Business"],
  analytics: ["ANL", "Analytics"], bazid: ["BID", "BazID"], operations: ["OPS", "Operations"],
  admin: ["ADM", "Admin"], website: ["BAZ", "Website"], fraud: ["FRD", "Fraud"],
  security: ["SEC", "Security"], legal: ["LGL", "Legal"], privacy: ["PRV", "Privacy"],
} as const;
export type SupportApp = keyof typeof supportApps;
export const supportAppIds = Object.keys(supportApps) as [SupportApp, ...SupportApp[]];
