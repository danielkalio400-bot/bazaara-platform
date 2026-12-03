CREATE TABLE "DriveCostumeSupplierCredit" (
 "id" TEXT NOT NULL, "purchaseId" TEXT NOT NULL, "market" TEXT NOT NULL, "supplierReference" TEXT NOT NULL, "reference" TEXT NOT NULL,
 "amountMinor" BIGINT NOT NULL CHECK ("amountMinor">0), "currency" TEXT NOT NULL, "evidenceReference" TEXT NOT NULL, "reason" TEXT NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'REQUESTED', "requestedBy" TEXT NOT NULL, "reviewedBy" TEXT, "reviewReason" TEXT, "reviewedAt" TIMESTAMP(3),
 "version" INTEGER NOT NULL DEFAULT 1, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "DriveCostumeSupplierCredit_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "DriveCostumeSupplierCredit_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "DriveCostumePurchase"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "DriveCostumeSupplierCredit_market_supplierReference_reference_key" ON "DriveCostumeSupplierCredit"("market","supplierReference","reference");
CREATE INDEX "DriveCostumeSupplierCredit_purchaseId_status_idx" ON "DriveCostumeSupplierCredit"("purchaseId","status");
ALTER TABLE "DriveCostumePurchase" ADD COLUMN "reviewedInvoiceMinor" BIGINT;
