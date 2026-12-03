BEGIN;
-- Nullable fields preserve existing rows. Unknown years cannot qualify for Comfort.
ALTER TABLE "DriveVehicle" ADD COLUMN "modelYear" INTEGER, ADD COLUMN "modelYearVerifiedAt" TIMESTAMP(3);
CREATE TABLE "DriveVerificationCase" (
 "id" TEXT NOT NULL PRIMARY KEY, "userId" TEXT NOT NULL UNIQUE, "version" INTEGER NOT NULL DEFAULT 1, "status" TEXT NOT NULL DEFAULT 'DRAFT',
 "vehicle" JSONB, "vehicleId" TEXT UNIQUE, "identityType" TEXT NOT NULL DEFAULT 'PASSPORT', "identityCountry" TEXT NOT NULL DEFAULT 'NG',
 "consentedAt" TIMESTAMP(3), "challengeId" TEXT, "challengeOrder" TEXT[] DEFAULT ARRAY[]::TEXT[], "challengeExpiresAt" TIMESTAMP(3),
 "providerBinding" TEXT, "providerSessionId" TEXT UNIQUE, "providerUrl" TEXT, "providerStatus" TEXT NOT NULL DEFAULT 'NOT_STARTED',
 "providerStartedAt" TIMESTAMP(3), "providerPolledAt" TIMESTAMP(3), "providerDecisionAt" TIMESTAMP(3), "submittedAt" TIMESTAMP(3),
 "reviewedAt" TIMESTAMP(3), "reviewedBy" TEXT, "reviewNote" TEXT, "verifiedPassengerSeats" INTEGER,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "DriveVerificationCase_status_updatedAt_idx" ON "DriveVerificationCase"("status","updatedAt");
CREATE TABLE "DriveVerificationEvidence" (
 "id" TEXT NOT NULL PRIMARY KEY, "caseId" TEXT NOT NULL, "kind" TEXT NOT NULL, "assetId" TEXT NOT NULL UNIQUE,
 "expiresAt" TIMESTAMP(3), "capturedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "DriveVerificationEvidence_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "DriveVerificationCase"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "DriveVerificationEvidence_caseId_kind_key" UNIQUE ("caseId","kind")
);
CREATE TABLE "DriveVehicleCatalogEntry" (
 "id" TEXT NOT NULL PRIMARY KEY, "makeId" TEXT NOT NULL, "make" TEXT NOT NULL, "modelId" TEXT NOT NULL, "model" TEXT NOT NULL,
 "year" INTEGER NOT NULL, "market" TEXT NOT NULL, "payload" JSONB NOT NULL, "createdBy" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "DriveVehicleCatalogEntry_makeId_modelId_year_market_idx" ON "DriveVehicleCatalogEntry"("makeId","modelId","year","market");
COMMIT;
