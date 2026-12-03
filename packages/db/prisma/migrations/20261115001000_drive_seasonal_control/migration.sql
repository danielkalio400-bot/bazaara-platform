CREATE TABLE "DriveSeasonalControl" (
 "market" TEXT PRIMARY KEY CHECK ("market" IN ('NG','GH')),
 "suspended" BOOLEAN NOT NULL DEFAULT false, "version" INTEGER NOT NULL DEFAULT 1 CHECK ("version">0),
 "changedBy" TEXT NOT NULL, "changedAt" TIMESTAMP(3) NOT NULL
);
