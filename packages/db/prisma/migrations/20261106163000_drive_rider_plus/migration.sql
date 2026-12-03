-- Additive Rider Plus migration. Existing driver plans and Wallet balances are preserved.
-- AlterTable
ALTER TABLE "public"."DriveRide" ADD COLUMN     "riderPlusPriority" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "public"."DriveRiderPlusCatalog" (
    "id" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "config" JSONB NOT NULL,
    "updatedBy" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DriveRiderPlusCatalog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."DriveRiderPlusSubscription" (
    "userId" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "period" TEXT NOT NULL,
    "terms" JSONB NOT NULL,
    "catalogVersion" INTEGER NOT NULL,
    "priceMinor" BIGINT NOT NULL,
    "pausedAt" TIMESTAMP(3),
    "windowStart" TIMESTAMP(3) NOT NULL,
    "windowEnd" TIMESTAMP(3) NOT NULL,
    "windowIndex" INTEGER NOT NULL DEFAULT 0,
    "cashbackUsedMinor" BIGINT NOT NULL DEFAULT 0,
    "cancellationsUsed" INTEGER NOT NULL DEFAULT 0,
    "monthlyPayments" INTEGER NOT NULL DEFAULT 0,
    "yearlyPayments" INTEGER NOT NULL DEFAULT 0,
    "trialUsedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DriveRiderPlusSubscription_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "public"."DriveRiderPlusTrip" (
    "rideId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "payerUserId" TEXT NOT NULL,
    "cashbackMinor" BIGINT NOT NULL DEFAULT 0,
    "windowStart" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RESERVED',
    "cancellationWaived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DriveRiderPlusTrip_pkey" PRIMARY KEY ("rideId")
);

-- CreateIndex
CREATE INDEX "DriveRiderPlusSubscription_endsAt_pausedAt_idx" ON "public"."DriveRiderPlusSubscription"("endsAt", "pausedAt");

-- CreateIndex
CREATE INDEX "DriveRiderPlusTrip_userId_status_idx" ON "public"."DriveRiderPlusTrip"("userId", "status");

-- AddForeignKey
ALTER TABLE "public"."DriveRiderPlusSubscription" ADD CONSTRAINT "DriveRiderPlusSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."DriveRiderPlusTrip" ADD CONSTRAINT "DriveRiderPlusTrip_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."DriveRiderPlusTrip" ADD CONSTRAINT "DriveRiderPlusTrip_rideId_fkey" FOREIGN KEY ("rideId") REFERENCES "public"."DriveRide"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

