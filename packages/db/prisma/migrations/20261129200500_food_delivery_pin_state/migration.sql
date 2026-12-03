ALTER TABLE "FoodOrder"
    ADD COLUMN "deliveryPinVerifiedBy" TEXT,
    ADD COLUMN "deliveryPinAttempts" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "deliveryPinLockedUntil" TIMESTAMP(3);
