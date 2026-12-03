BEGIN;
CREATE TABLE "DriveWebsiteRevision" (
  "id" TEXT PRIMARY KEY,
  "market" TEXT NOT NULL CHECK ("market" IN ('NG', 'GH')),
  "section" TEXT NOT NULL,
  "content" JSONB NOT NULL,
  "reason" TEXT NOT NULL,
  "authoredBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "approvedBy" TEXT,
  "approvedAt" TIMESTAMP(3),
  "activatedAt" TIMESTAMP(3),
  "restoredFromId" TEXT
);
CREATE INDEX "DriveWebsiteRevision_market_section_activatedAt_idx"
  ON "DriveWebsiteRevision" ("market", "section", "activatedAt" DESC);
COMMIT;
