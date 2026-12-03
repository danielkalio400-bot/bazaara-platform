CREATE TABLE "ShoppingClassifiedListing" (
  "id" TEXT PRIMARY KEY,
  "sellerUserId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "country" TEXT NOT NULL CHECK ("country" IN ('NG', 'GH')),
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "priceMinor" INTEGER NOT NULL CHECK ("priceMinor" > 0),
  "contactEmail" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "archivedAt" TIMESTAMP(3)
);

CREATE INDEX "ShoppingClassifiedListing_country_archivedAt_createdAt_idx"
  ON "ShoppingClassifiedListing" ("country", "archivedAt", "createdAt" DESC);
CREATE INDEX "ShoppingClassifiedListing_sellerUserId_createdAt_idx"
  ON "ShoppingClassifiedListing" ("sellerUserId", "createdAt" DESC);
