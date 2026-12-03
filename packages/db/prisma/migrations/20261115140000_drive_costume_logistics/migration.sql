-- CreateTable
CREATE TABLE "DriveCostumeTransfer" (
    "id" TEXT NOT NULL,
    "sourceStockId" TEXT NOT NULL,
    "destinationCentreId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "receivedQuantity" INTEGER NOT NULL DEFAULT 0,
    "quarantinedQuantity" INTEGER NOT NULL DEFAULT 0,
    "missingQuantity" INTEGER NOT NULL DEFAULT 0,
    "missingResolved" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'REQUESTED',
    "version" INTEGER NOT NULL DEFAULT 1,
    "requestedBy" TEXT NOT NULL,
    "approvedBy" TEXT,
    "dispatchedBy" TEXT,
    "receivedBy" TEXT,
    "reason" TEXT NOT NULL,
    "dispatchReference" TEXT,
    "receiptReference" TEXT,
    "dispatchedAt" TIMESTAMP(3),
    "receivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DriveCostumeTransfer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DriveCostumeReturn" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "slotId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'REQUESTED',
    "previousBookingStatus" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "reason" TEXT NOT NULL,
    "requestedBy" TEXT NOT NULL,
    "removedBy" TEXT,
    "inspectedBy" TEXT,
    "disposition" TEXT,
    "inventoryCredited" BOOLEAN NOT NULL DEFAULT false,
    "evidenceReference" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DriveCostumeReturn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DriveCostumeQuarantine" (
    "id" TEXT NOT NULL,
    "sourceReference" TEXT NOT NULL,
    "centreId" TEXT NOT NULL,
    "packageId" TEXT NOT NULL,
    "size" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'QUARANTINED',
    "version" INTEGER NOT NULL DEFAULT 1,
    "quarantinedBy" TEXT NOT NULL,
    "reviewedBy" TEXT,
    "reason" TEXT NOT NULL,
    "evidenceReference" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DriveCostumeQuarantine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DriveCostumeTransfer_status_createdAt_idx" ON "DriveCostumeTransfer"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "DriveCostumeReturn_bookingId_key" ON "DriveCostumeReturn"("bookingId");

-- CreateIndex
CREATE INDEX "DriveCostumeReturn_status_createdAt_idx" ON "DriveCostumeReturn"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "DriveCostumeQuarantine_sourceReference_key" ON "DriveCostumeQuarantine"("sourceReference");

-- CreateIndex
CREATE INDEX "DriveCostumeQuarantine_status_createdAt_idx" ON "DriveCostumeQuarantine"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "DriveCostumeTransfer" ADD CONSTRAINT "DriveCostumeTransfer_sourceStockId_fkey" FOREIGN KEY ("sourceStockId") REFERENCES "DriveCostumeStock"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriveCostumeTransfer" ADD CONSTRAINT "DriveCostumeTransfer_destinationCentreId_fkey" FOREIGN KEY ("destinationCentreId") REFERENCES "DriveCostumeCentre"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriveCostumeReturn" ADD CONSTRAINT "DriveCostumeReturn_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "DriveCostumeBooking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriveCostumeReturn" ADD CONSTRAINT "DriveCostumeReturn_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "DriveCostumeSlot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriveCostumeQuarantine" ADD CONSTRAINT "DriveCostumeQuarantine_centreId_fkey" FOREIGN KEY ("centreId") REFERENCES "DriveCostumeCentre"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriveCostumeQuarantine" ADD CONSTRAINT "DriveCostumeQuarantine_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "DriveCostumePackage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Keep physical counts coherent even when a client bypasses application validation.
ALTER TABLE "DriveCostumeTransfer" ADD CONSTRAINT "DriveCostumeTransfer_counts_check" CHECK ("quantity" > 0 AND "receivedQuantity" >= 0 AND "receivedQuantity" <= "quantity" AND "quarantinedQuantity" >= 0 AND "quarantinedQuantity" <= "receivedQuantity" AND "missingQuantity" >= 0 AND "missingQuantity" <= "quantity" AND "version" > 0);
ALTER TABLE "DriveCostumeReturn" ADD CONSTRAINT "DriveCostumeReturn_version_check" CHECK ("version" > 0);
ALTER TABLE "DriveCostumeQuarantine" ADD CONSTRAINT "DriveCostumeQuarantine_counts_check" CHECK ("quantity" > 0 AND "version" > 0);
