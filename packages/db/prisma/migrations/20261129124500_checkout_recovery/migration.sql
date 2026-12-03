CREATE TABLE "ShoppingCheckoutRecovery" (
    "checkoutId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "requestedById" TEXT NOT NULL,
    "generation" TEXT NOT NULL,
    "quote" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "challengeHash" TEXT,
    "challengeUntil" TIMESTAMP(3),
    "failures" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "orderId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ShoppingCheckoutRecovery_pkey" PRIMARY KEY ("checkoutId"),
    CONSTRAINT "ShoppingCheckoutRecovery_checkoutId_fkey" FOREIGN KEY ("checkoutId") REFERENCES "ShoppingCheckout"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ShoppingCheckoutRecovery_generation_key" ON "ShoppingCheckoutRecovery"("generation");
CREATE UNIQUE INDEX "ShoppingCheckoutRecovery_orderId_key" ON "ShoppingCheckoutRecovery"("orderId");
CREATE INDEX "ShoppingCheckoutRecovery_customerId_status_expiresAt_idx" ON "ShoppingCheckoutRecovery"("customerId", "status", "expiresAt");
