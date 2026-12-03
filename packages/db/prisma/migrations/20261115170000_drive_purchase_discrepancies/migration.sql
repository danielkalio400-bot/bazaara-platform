-- CreateTable
CREATE TABLE "DriveCostumePurchaseDiscrepancy" (
    "id" TEXT NOT NULL,
    "purchaseId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "reference" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "evidenceReference" TEXT NOT NULL,
    "reportedBy" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "resolvedBy" TEXT,
    "resolutionReference" TEXT,
    "resolutionReason" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DriveCostumePurchaseDiscrepancy_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DriveCostumePurchaseDiscrepancy_purchaseId_status_idx" ON "DriveCostumePurchaseDiscrepancy"("purchaseId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "DriveCostumePurchaseDiscrepancy_purchaseId_reference_key" ON "DriveCostumePurchaseDiscrepancy"("purchaseId", "reference");

-- AddForeignKey
ALTER TABLE "DriveCostumePurchaseDiscrepancy" ADD CONSTRAINT "DriveCostumePurchaseDiscrepancy_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "DriveCostumePurchase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "DriveCostumePurchaseDiscrepancy" ADD CONSTRAINT "DriveCostumePurchaseDiscrepancy_positive_quantity" CHECK (quantity>0);
