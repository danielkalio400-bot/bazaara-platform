-- AlterTable
ALTER TABLE "DriveCostumePackage" ADD COLUMN     "catalogue" JSONB;

-- AlterTable
ALTER TABLE "DriveCostumeStock" ADD COLUMN     "minimumAvailable" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "DriveCostumeBooking" ADD COLUMN     "catalogueSnapshot" JSONB,
ADD COLUMN     "reuseBlocked" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "DriveDriversDayProgramme" (
    "id" TEXT NOT NULL,
    "market" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "config" JSONB NOT NULL,
    "authoredBy" TEXT NOT NULL,
    "approvedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DriveDriversDayProgramme_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DriveDriversDayNomination" (
    "id" TEXT NOT NULL,
    "programmeId" TEXT NOT NULL,
    "driverUserId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "state" TEXT NOT NULL DEFAULT 'NOMINATED',
    "evidence" TEXT NOT NULL,
    "assessment" JSONB NOT NULL,
    "nominatedBy" TEXT NOT NULL,
    "decidedBy" TEXT,
    "decisionReason" TEXT,
    "responseAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DriveDriversDayNomination_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DriveDriversDayTravel" (
    "id" TEXT NOT NULL,
    "nominationId" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'REPORTED',
    "version" INTEGER NOT NULL DEFAULT 1,
    "details" JSONB NOT NULL,
    "recordedBy" TEXT NOT NULL,
    "verifiedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DriveDriversDayTravel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DriveCostumeReuse" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "slotId" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'REQUESTED',
    "version" INTEGER NOT NULL DEFAULT 1,
    "requestedBy" TEXT NOT NULL,
    "inspectedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DriveCostumeReuse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DriveCostumeSupplierSettlement" (
    "id" TEXT NOT NULL,
    "purchaseId" TEXT NOT NULL,
    "market" TEXT NOT NULL,
    "supplierOrganizationId" TEXT NOT NULL,
    "walletId" TEXT NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "currency" TEXT NOT NULL,
    "contractReference" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'REQUESTED',
    "version" INTEGER NOT NULL DEFAULT 1,
    "requestedBy" TEXT NOT NULL,
    "approvedBy" TEXT,
    "ledgerReference" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DriveCostumeSupplierSettlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DriveCostumeSupplierAllocation" (
    "settlementId" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "amountMinor" BIGINT NOT NULL,

    CONSTRAINT "DriveCostumeSupplierAllocation_pkey" PRIMARY KEY ("settlementId","bookingId")
);

-- CreateIndex
CREATE INDEX "DriveDriversDayProgramme_market_year_state_idx" ON "DriveDriversDayProgramme"("market", "year", "state");

-- CreateIndex
CREATE INDEX "DriveDriversDayNomination_driverUserId_state_idx" ON "DriveDriversDayNomination"("driverUserId", "state");

-- CreateIndex
CREATE UNIQUE INDEX "DriveDriversDayNomination_programmeId_driverUserId_key" ON "DriveDriversDayNomination"("programmeId", "driverUserId");

-- CreateIndex
CREATE INDEX "DriveDriversDayTravel_nominationId_createdAt_idx" ON "DriveDriversDayTravel"("nominationId", "createdAt");

-- CreateIndex
CREATE INDEX "DriveCostumeReuse_state_createdAt_idx" ON "DriveCostumeReuse"("state", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "DriveCostumeReuse_bookingId_event_year_key" ON "DriveCostumeReuse"("bookingId", "event", "year");

-- CreateIndex
CREATE UNIQUE INDEX "DriveCostumeSupplierSettlement_purchaseId_key" ON "DriveCostumeSupplierSettlement"("purchaseId");

-- CreateIndex
CREATE UNIQUE INDEX "DriveCostumeSupplierSettlement_ledgerReference_key" ON "DriveCostumeSupplierSettlement"("ledgerReference");

-- CreateIndex
CREATE INDEX "DriveCostumeSupplierSettlement_market_status_createdAt_idx" ON "DriveCostumeSupplierSettlement"("market", "status", "createdAt");

-- CreateIndex
CREATE INDEX "DriveCostumeSupplierAllocation_bookingId_idx" ON "DriveCostumeSupplierAllocation"("bookingId");

-- AddForeignKey
ALTER TABLE "DriveDriversDayNomination" ADD CONSTRAINT "DriveDriversDayNomination_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "DriveDriversDayProgramme"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriveDriversDayTravel" ADD CONSTRAINT "DriveDriversDayTravel_nominationId_fkey" FOREIGN KEY ("nominationId") REFERENCES "DriveDriversDayNomination"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriveCostumeReuse" ADD CONSTRAINT "DriveCostumeReuse_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "DriveCostumeBooking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriveCostumeReuse" ADD CONSTRAINT "DriveCostumeReuse_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "DriveCostumeSlot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriveCostumeSupplierSettlement" ADD CONSTRAINT "DriveCostumeSupplierSettlement_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "DriveCostumePurchase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriveCostumeSupplierAllocation" ADD CONSTRAINT "DriveCostumeSupplierAllocation_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "DriveCostumeSupplierSettlement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriveCostumeSupplierAllocation" ADD CONSTRAINT "DriveCostumeSupplierAllocation_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "DriveCostumeBooking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

