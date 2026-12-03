CREATE TABLE "TravelMerchantPayment" (
 "id" TEXT NOT NULL, "merchantReference" TEXT NOT NULL, "ownerId" TEXT NOT NULL,
 "idempotencyKey" TEXT NOT NULL, "provider" TEXT NOT NULL DEFAULT 'PAYSTACK',
 "providerReference" TEXT, "amountMinor" BIGINT NOT NULL, "currency" TEXT NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'INITIALIZING', "test" BOOLEAN NOT NULL,
 "checkoutUrl" TEXT, "capturedAt" TIMESTAMP(3), "ledgerTransactionId" TEXT,
 "failureMessage" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "TravelMerchantPayment_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "TravelMerchantPayment_positive_amount" CHECK ("amountMinor">0)
);
CREATE UNIQUE INDEX "TravelMerchantPayment_merchantReference_key" ON "TravelMerchantPayment"("merchantReference");
CREATE UNIQUE INDEX "TravelMerchantPayment_idempotencyKey_key" ON "TravelMerchantPayment"("idempotencyKey");
CREATE UNIQUE INDEX "TravelMerchantPayment_providerReference_key" ON "TravelMerchantPayment"("providerReference");
CREATE INDEX "TravelMerchantPayment_ownerId_createdAt_idx" ON "TravelMerchantPayment"("ownerId","createdAt");
CREATE TABLE "TravelMerchantRefund" (
 "id" TEXT NOT NULL, "paymentId" TEXT NOT NULL, "idempotencyKey" TEXT NOT NULL,
 "providerReference" TEXT, "amountMinor" BIGINT NOT NULL,
 "status" TEXT NOT NULL DEFAULT 'INITIALIZING', "ledgerTransactionId" TEXT,
 "failureMessage" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "TravelMerchantRefund_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "TravelMerchantRefund_positive_amount" CHECK ("amountMinor">0),
 CONSTRAINT "TravelMerchantRefund_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "TravelMerchantPayment"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "TravelMerchantRefund_idempotencyKey_key" ON "TravelMerchantRefund"("idempotencyKey");
CREATE INDEX "TravelMerchantRefund_paymentId_status_idx" ON "TravelMerchantRefund"("paymentId","status");
