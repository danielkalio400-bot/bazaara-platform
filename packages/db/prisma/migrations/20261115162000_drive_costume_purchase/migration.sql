-- CreateTable
CREATE TABLE "DriveCostumePurchase" (
    "id" TEXT NOT NULL,
    "market" TEXT NOT NULL,
    "centreId" TEXT NOT NULL,
    "packageId" TEXT NOT NULL,
    "supplierReference" TEXT NOT NULL,
    "supplierName" TEXT NOT NULL,
    "quoteReference" TEXT NOT NULL,
    "size" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitMinor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'REQUESTED',
    "version" INTEGER NOT NULL DEFAULT 1,
    "requestedBy" TEXT NOT NULL,
    "approvedBy" TEXT,
    "orderedBy" TEXT,
    "receivedBy" TEXT,
    "invoiceReviewedBy" TEXT,
    "orderReference" TEXT,
    "receiptReference" TEXT,
    "invoiceReference" TEXT,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DriveCostumePurchase_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DriveCostumePurchase_market_status_createdAt_idx" ON "DriveCostumePurchase"("market", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "DriveCostumePurchase_market_supplierReference_invoiceRefere_key" ON "DriveCostumePurchase"("market", "supplierReference", "invoiceReference");

-- AddForeignKey
ALTER TABLE "DriveCostumePurchase" ADD CONSTRAINT "DriveCostumePurchase_centreId_fkey" FOREIGN KEY ("centreId") REFERENCES "DriveCostumeCentre"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriveCostumePurchase" ADD CONSTRAINT "DriveCostumePurchase_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "DriveCostumePackage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "DriveCostumePurchase" ADD CONSTRAINT "DriveCostumePurchase_positive_counts" CHECK ("quantity" > 0 AND "unitMinor" > 0 AND "version" > 0);
