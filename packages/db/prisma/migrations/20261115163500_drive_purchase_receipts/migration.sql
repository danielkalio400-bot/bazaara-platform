-- AlterTable
ALTER TABLE "DriveCostumePurchase" ADD COLUMN     "receivedQuantity" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "DriveCostumePurchaseReceipt" (
    "id" TEXT NOT NULL,
    "purchaseId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "reference" TEXT NOT NULL,
    "receivedBy" TEXT,
    "legacy" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DriveCostumePurchaseReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DriveCostumePurchaseReceipt_purchaseId_reference_key" ON "DriveCostumePurchaseReceipt"("purchaseId", "reference");

-- AddForeignKey
ALTER TABLE "DriveCostumePurchaseReceipt" ADD CONSTRAINT "DriveCostumePurchaseReceipt_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "DriveCostumePurchase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Preserve previously confirmed complete receipts; do not invent missing staff identities.
UPDATE "DriveCostumePurchase" SET "receivedQuantity"="quantity" WHERE status IN ('RECEIVED','INVOICE_REVIEWED');
INSERT INTO "DriveCostumePurchaseReceipt" (id,"purchaseId",quantity,reference,"receivedBy",legacy,"createdAt") SELECT 'legacy-receipt:'||id,id,quantity,COALESCE("receiptReference",'Historical receipt reference unavailable'),"receivedBy",true,"updatedAt" FROM "DriveCostumePurchase" WHERE status IN ('RECEIVED','INVOICE_REVIEWED');
ALTER TABLE "DriveCostumePurchase" ADD CONSTRAINT "DriveCostumePurchase_received_check" CHECK ("receivedQuantity">=0 AND "receivedQuantity"<=quantity);
ALTER TABLE "DriveCostumePurchaseReceipt" ADD CONSTRAINT "DriveCostumePurchaseReceipt_positive_check" CHECK (quantity>0);
