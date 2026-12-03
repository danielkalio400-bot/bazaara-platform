CREATE TABLE "DriveRecognitionProgramme" (
 "id" TEXT PRIMARY KEY, "market" TEXT NOT NULL, "year" INTEGER NOT NULL,
 "version" INTEGER NOT NULL DEFAULT 1, "state" TEXT NOT NULL DEFAULT 'DRAFT',
 "title" TEXT NOT NULL, "selectionPolicy" TEXT NOT NULL, "travelTerms" TEXT NOT NULL,
 "hostCity" TEXT NOT NULL, "authoredBy" TEXT NOT NULL, "approvedBy" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "DriveRecognitionProgramme_market_year_state_idx" ON "DriveRecognitionProgramme"("market","year","state");
CREATE TABLE "DriveRecognitionNomination" (
 "id" TEXT PRIMARY KEY, "programmeId" TEXT NOT NULL REFERENCES "DriveRecognitionProgramme"("id"),
 "driverUserId" TEXT NOT NULL, "version" INTEGER NOT NULL DEFAULT 1,
 "state" TEXT NOT NULL DEFAULT 'NOMINATED', "statement" TEXT NOT NULL,
 "decisionReason" TEXT, "reviewedBy" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "DriveRecognitionNomination_programmeId_driverUserId_key"
 ON "DriveRecognitionNomination"("programmeId","driverUserId");
