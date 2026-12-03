-- AlterTable
ALTER TABLE "DriveRide" ADD COLUMN     "arrivedAt" TIMESTAMP(3),
ADD COLUMN     "cancellationKind" TEXT,
ADD COLUMN     "dropoffPinAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "dropoffPinHash" TEXT,
ADD COLUMN     "dropoffPinLockedUntil" TIMESTAMP(3),
ADD COLUMN     "dropoffVerifiedAt" TIMESTAMP(3),
ADD COLUMN     "pickupPinAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "pickupPinLockedUntil" TIMESTAMP(3),
ADD COLUMN     "pickupVerifiedAt" TIMESTAMP(3),
ADD COLUMN     "pinEnvelope" TEXT,
ADD COLUMN     "pinExpiresAt" TIMESTAMP(3),
ADD COLUMN     "riderNotifiedAt" TIMESTAMP(3),
ADD COLUMN     "waitingChargedMinor" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "waitingEndsAt" TIMESTAMP(3),
ADD COLUMN     "waitingReservedMinor" BIGINT NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "DriveFareHold" ADD COLUMN     "capturedAt" TIMESTAMP(3),
ADD COLUMN     "depositMinor" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "legacy" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "reservedMinor" BIGINT NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "DriveCommand" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "response" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DriveCommand_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DrivePolicy" (
    "id" TEXT NOT NULL,
    "region" TEXT NOT NULL,
    "config" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "proposedByUserId" TEXT NOT NULL,
    "approvedByUserId" TEXT,
    "approvedAt" TIMESTAMP(3),
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DrivePolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DriveTripShare" (
    "id" TEXT NOT NULL,
    "rideId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DriveTripShare_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DriveIncident" (
    "id" TEXT NOT NULL,
    "rideId" TEXT NOT NULL,
    "reporterUserId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "reviewedByUserId" TEXT,
    "resolution" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DriveIncident_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DriveLocationException" (
    "id" TEXT NOT NULL,
    "rideId" TEXT NOT NULL,
    "requestedBy" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "approvedByUserId" TEXT,
    "decisionReason" TEXT,
    "actualLocation" JSONB,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMP(3),
    "usedAt" TIMESTAMP(3),

    CONSTRAINT "DriveLocationException_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DriveMessage" (
    "id" TEXT NOT NULL,
    "rideId" TEXT NOT NULL,
    "senderUserId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DriveMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DriveCommand_actorId_scope_key_key" ON "DriveCommand"("actorId", "scope", "key");

-- CreateIndex
CREATE INDEX "DrivePolicy_region_status_effectiveFrom_idx" ON "DrivePolicy"("region", "status", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "DriveTripShare_tokenHash_key" ON "DriveTripShare"("tokenHash");

-- CreateIndex
CREATE INDEX "DriveTripShare_rideId_expiresAt_idx" ON "DriveTripShare"("rideId", "expiresAt");

-- CreateIndex
CREATE INDEX "DriveIncident_status_createdAt_idx" ON "DriveIncident"("status", "createdAt");

-- CreateIndex
CREATE INDEX "DriveIncident_rideId_createdAt_idx" ON "DriveIncident"("rideId", "createdAt");

-- CreateIndex
CREATE INDEX "DriveLocationException_rideId_status_idx" ON "DriveLocationException"("rideId", "status");

-- CreateIndex
CREATE INDEX "DriveMessage_rideId_createdAt_idx" ON "DriveMessage"("rideId", "createdAt");

-- AddForeignKey
ALTER TABLE "DriveTripShare" ADD CONSTRAINT "DriveTripShare_rideId_fkey" FOREIGN KEY ("rideId") REFERENCES "DriveRide"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriveIncident" ADD CONSTRAINT "DriveIncident_rideId_fkey" FOREIGN KEY ("rideId") REFERENCES "DriveRide"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriveLocationException" ADD CONSTRAINT "DriveLocationException_rideId_fkey" FOREIGN KEY ("rideId") REFERENCES "DriveRide"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriveMessage" ADD CONSTRAINT "DriveMessage_rideId_fkey" FOREIGN KEY ("rideId") REFERENCES "DriveRide"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Preserve legacy full-escrow holds. They have already been fully collected.
-- Pre-trip cancellation refunds them in full under their original terms.
UPDATE "DriveFareHold" SET "depositMinor" = "amountMinor", "reservedMinor" = 0,
  "capturedAt" = "createdAt", "legacy" = TRUE;
