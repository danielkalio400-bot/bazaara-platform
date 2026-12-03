ALTER TABLE "AppAppearance" ADD COLUMN "iconAssetId" TEXT;
CREATE INDEX "AppAppearance_iconAssetId_idx" ON "AppAppearance"("iconAssetId");
