-- AlterTable
ALTER TABLE "DriveDriverProfile" ADD COLUMN     "locationMocked" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "DriveVoiceCall" (
    "id" TEXT NOT NULL,
    "rideId" TEXT NOT NULL,
    "initiatorUserId" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "providerCallId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'SUBMITTING',
    "endRequested" BOOLEAN NOT NULL DEFAULT false,
    "lastSequence" INTEGER NOT NULL DEFAULT -1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "DriveVoiceCall_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DriveVoiceCall_providerCallId_key" ON "DriveVoiceCall"("providerCallId");

-- CreateIndex
CREATE INDEX "DriveVoiceCall_rideId_status_idx" ON "DriveVoiceCall"("rideId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "DriveVoiceCall_initiatorUserId_rideId_idempotencyKey_key" ON "DriveVoiceCall"("initiatorUserId", "rideId", "idempotencyKey");

-- AddForeignKey
ALTER TABLE "DriveVoiceCall" ADD CONSTRAINT "DriveVoiceCall_rideId_fkey" FOREIGN KEY ("rideId") REFERENCES "DriveRide"("id") ON DELETE CASCADE ON UPDATE CASCADE;

