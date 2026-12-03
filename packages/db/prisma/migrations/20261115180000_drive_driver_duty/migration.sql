-- CreateTable
CREATE TABLE "DriveDriverDuty" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "market" TEXT NOT NULL,
    "policyId" TEXT,
    "workedMs" BIGINT NOT NULL DEFAULT 0,
    "onlineSince" TIMESTAMP(3),
    "offlineSince" TIMESTAMP(3),
    "pauseRequested" BOOLEAN NOT NULL DEFAULT false,
    "observedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "DriveDriverDuty_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DriveDriverDutyEvent" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "market" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "policyId" TEXT,
    "workedMs" BIGINT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DriveDriverDutyEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DriveDriverDuty_market_observedAt_idx" ON "DriveDriverDuty"("market", "observedAt");

-- CreateIndex
CREATE UNIQUE INDEX "DriveDriverDuty_userId_market_key" ON "DriveDriverDuty"("userId", "market");

-- CreateIndex
CREATE INDEX "DriveDriverDutyEvent_userId_market_createdAt_idx" ON "DriveDriverDutyEvent"("userId", "market", "createdAt");

ALTER TABLE "DriveDriverDuty" ADD CONSTRAINT "DriveDriverDuty_nonnegative" CHECK ("workedMs">=0 AND version>0 AND NOT ("onlineSince" IS NOT NULL AND "offlineSince" IS NOT NULL));
ALTER TABLE "DriveDriverDutyEvent" ADD CONSTRAINT "DriveDriverDutyEvent_nonnegative" CHECK ("workedMs">=0);
