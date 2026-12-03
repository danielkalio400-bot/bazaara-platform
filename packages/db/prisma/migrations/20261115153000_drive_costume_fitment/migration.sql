-- Existing packages require explicit vehicle-model safety approval before further payment or issue.
-- No ride eligibility, installed vehicle record, Wallet balance or historical booking is changed.
-- AlterTable
ALTER TABLE "DriveCostumePackage" ADD COLUMN     "requiresVehicleFitment" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "DriveCostumeBooking" ADD COLUMN     "fitmentSnapshot" JSONB;

-- CreateTable
CREATE TABLE "DriveCostumeFitment" (
    "id" TEXT NOT NULL,
    "packageId" TEXT NOT NULL,
    "market" TEXT NOT NULL,
    "makeKey" TEXT NOT NULL,
    "modelKey" TEXT NOT NULL,
    "yearFrom" INTEGER NOT NULL,
    "yearTo" INTEGER NOT NULL,
    "materialSpecification" TEXT NOT NULL,
    "allowedZones" TEXT[],
    "installationGuideReference" TEXT NOT NULL,
    "evidenceReference" TEXT NOT NULL,
    "proposedBy" TEXT NOT NULL,
    "approvedBy" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PROPOSED',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DriveCostumeFitment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DriveCostumeFitment_packageId_market_status_idx" ON "DriveCostumeFitment"("packageId", "market", "status");

-- AddForeignKey
ALTER TABLE "DriveCostumeFitment" ADD CONSTRAINT "DriveCostumeFitment_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "DriveCostumePackage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "DriveCostumeFitment" ADD CONSTRAINT "DriveCostumeFitment_years_check" CHECK ("yearFrom" >= 1900 AND "yearTo" <= 2100 AND "yearFrom" <= "yearTo" AND "version" > 0);
