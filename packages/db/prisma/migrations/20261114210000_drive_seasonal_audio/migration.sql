CREATE TABLE "DriveSeasonalAudio" (
 "id" TEXT PRIMARY KEY,
 "market" TEXT NOT NULL CHECK ("market" IN ('NG','GH')),
 "event" TEXT NOT NULL,
 "audience" TEXT NOT NULL CHECK ("audience" IN ('RIDER','DRIVER','BOTH')),
 "kind" TEXT NOT NULL CHECK ("kind" IN ('GREETING','EFFECT')),
 "language" TEXT NOT NULL CHECK ("language" IN ('en-NG','en-GH')),
 "text" TEXT NOT NULL, "voiceName" TEXT NOT NULL,
 "bytes" BYTEA NOT NULL CHECK (octet_length("bytes") BETWEEN 44 AND 2097152),
 "sha256" TEXT NOT NULL, "durationMs" INTEGER NOT NULL CHECK ("durationMs" BETWEEN 200 AND 15000),
 "state" TEXT NOT NULL DEFAULT 'DRAFT' CHECK ("state" IN ('DRAFT','APPROVED','WITHDRAWN')),
 "version" INTEGER NOT NULL DEFAULT 1 CHECK ("version">0),
 "authoredBy" TEXT NOT NULL, "approvedBy" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK ("state" <> 'APPROVED' OR ("approvedBy" IS NOT NULL AND "approvedBy" <> "authoredBy"))
);
CREATE INDEX "DriveSeasonalAudio_market_event_state_idx" ON "DriveSeasonalAudio"("market","event","state");
