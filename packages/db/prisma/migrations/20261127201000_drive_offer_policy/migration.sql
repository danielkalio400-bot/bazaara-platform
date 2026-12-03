ALTER TABLE "DriveDriverProfile" ADD COLUMN "offerRestrictedUntil" TIMESTAMP(3), ADD COLUMN "offerPolicyResetAt" TIMESTAMP(3);
ALTER TABLE "DriveDispatchOffer" ADD COLUMN "shownAt" TIMESTAMP(3), ADD COLUMN "countedAt" TIMESTAMP(3);
CREATE INDEX "DriveDispatchOffer_driverUserId_countedAt_idx" ON "DriveDispatchOffer"("driverUserId", "countedAt");
