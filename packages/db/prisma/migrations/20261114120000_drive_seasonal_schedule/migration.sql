CREATE TABLE "DriveSeasonalSchedule" (
  "id" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "market" TEXT NOT NULL,
  "localDate" TEXT NOT NULL,
  "event" TEXT NOT NULL,
  "priority" INTEGER NOT NULL,
  "state" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("id", "version")
);
CREATE INDEX "DriveSeasonalSchedule_market_localDate_idx" ON "DriveSeasonalSchedule"("market", "localDate");
