CREATE TABLE "DriveCostumeSupplierReturn" (
 "id" TEXT NOT NULL, "discrepancyId" TEXT NOT NULL, "reference" TEXT NOT NULL, "quantity" INTEGER NOT NULL CHECK ("quantity">0), "status" TEXT NOT NULL DEFAULT 'REQUESTED', "requestedBy" TEXT NOT NULL, "approvedBy" TEXT, "dispatchedBy" TEXT, "confirmedBy" TEXT, "dispatchReference" TEXT, "supplierReceiptReference" TEXT, "evidenceReference" TEXT NOT NULL, "reason" TEXT NOT NULL, "version" INTEGER NOT NULL DEFAULT 1, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "DriveCostumeSupplierReturn_pkey" PRIMARY KEY ("id"), CONSTRAINT "DriveCostumeSupplierReturn_discrepancyId_fkey" FOREIGN KEY ("discrepancyId") REFERENCES "DriveCostumePurchaseDiscrepancy"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "DriveCostumeSupplierReturn_discrepancyId_reference_key" ON "DriveCostumeSupplierReturn"("discrepancyId","reference");
CREATE INDEX "DriveCostumeSupplierReturn_discrepancyId_status_idx" ON "DriveCostumeSupplierReturn"("discrepancyId","status");
