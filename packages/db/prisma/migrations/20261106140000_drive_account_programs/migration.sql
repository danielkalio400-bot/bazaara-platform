-- AlterTable
ALTER TABLE "public"."DriveFareHold" ADD COLUMN     "payerUserId" TEXT;

-- CreateTable
CREATE TABLE "public"."DriveProfilePhoto" (
    "userId" TEXT NOT NULL,
    "approvedAssetId" TEXT,
    "pendingAssetId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'NOT_SUBMITTED',
    "version" INTEGER NOT NULL DEFAULT 0,
    "submittedAt" TIMESTAMP(3),
    "reviewedAt" TIMESTAMP(3),
    "reviewedBy" TEXT,
    "reviewReason" TEXT,

    CONSTRAINT "DriveProfilePhoto_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "public"."DrivePlusSubscription" (
    "userId" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "priceMinor" BIGINT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'NGN',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DrivePlusSubscription_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "public"."DriveFamily" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "termsVersion" TEXT NOT NULL,
    "consentedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "DriveFamily_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."DriveFamilyMember" (
    "id" TEXT NOT NULL,
    "familyId" TEXT NOT NULL,
    "userId" TEXT,
    "phone" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'INVITED',
    "monthlyLimitMinor" BIGINT NOT NULL,
    "invitedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acceptedAt" TIMESTAMP(3),
    "removedAt" TIMESTAMP(3),

    CONSTRAINT "DriveFamilyMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."DriveFamilyTrip" (
    "rideId" TEXT NOT NULL,
    "familyId" TEXT NOT NULL,
    "memberId" TEXT,
    "riderUserId" TEXT NOT NULL,
    "spendMonth" TEXT NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RESERVED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DriveFamilyTrip_pkey" PRIMARY KEY ("rideId")
);

-- CreateTable
CREATE TABLE "public"."DrivePromotion" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "cashbackMinor" BIGINT NOT NULL,
    "minimumFareMinor" BIGINT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "maximumUses" INTEGER NOT NULL,
    "usedCount" INTEGER NOT NULL DEFAULT 0,
    "reservedCount" INTEGER NOT NULL DEFAULT 0,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DrivePromotion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."DrivePromotionRedemption" (
    "id" TEXT NOT NULL,
    "promotionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "payerUserId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'SAVED',
    "rideId" TEXT,
    "cashbackMinor" BIGINT NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usedAt" TIMESTAMP(3),

    CONSTRAINT "DrivePromotionRedemption_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DriveProfilePhoto_status_submittedAt_idx" ON "public"."DriveProfilePhoto"("status", "submittedAt");

-- CreateIndex
CREATE INDEX "DrivePlusSubscription_endsAt_idx" ON "public"."DrivePlusSubscription"("endsAt");

-- CreateIndex
CREATE UNIQUE INDEX "DriveFamily_ownerId_key" ON "public"."DriveFamily"("ownerId");

-- CreateIndex
CREATE INDEX "DriveFamilyMember_userId_status_idx" ON "public"."DriveFamilyMember"("userId", "status");

-- CreateIndex
CREATE INDEX "DriveFamilyMember_phone_status_idx" ON "public"."DriveFamilyMember"("phone", "status");

-- CreateIndex
CREATE UNIQUE INDEX "DriveFamilyMember_familyId_phone_key" ON "public"."DriveFamilyMember"("familyId", "phone");

-- CreateIndex
CREATE UNIQUE INDEX "DriveFamilyMember_familyId_userId_key" ON "public"."DriveFamilyMember"("familyId", "userId");

-- CreateIndex
CREATE INDEX "DriveFamilyTrip_familyId_createdAt_idx" ON "public"."DriveFamilyTrip"("familyId", "createdAt");

-- CreateIndex
CREATE INDEX "DriveFamilyTrip_memberId_spendMonth_status_idx" ON "public"."DriveFamilyTrip"("memberId", "spendMonth", "status");

-- CreateIndex
CREATE UNIQUE INDEX "DrivePromotion_code_key" ON "public"."DrivePromotion"("code");

-- CreateIndex
CREATE INDEX "DrivePromotion_active_endsAt_idx" ON "public"."DrivePromotion"("active", "endsAt");

-- CreateIndex
CREATE UNIQUE INDEX "DrivePromotionRedemption_rideId_key" ON "public"."DrivePromotionRedemption"("rideId");

-- CreateIndex
CREATE INDEX "DrivePromotionRedemption_userId_status_idx" ON "public"."DrivePromotionRedemption"("userId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "DrivePromotionRedemption_userId_promotionId_key" ON "public"."DrivePromotionRedemption"("userId", "promotionId");

-- AddForeignKey
ALTER TABLE "public"."DriveProfilePhoto" ADD CONSTRAINT "DriveProfilePhoto_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."DrivePlusSubscription" ADD CONSTRAINT "DrivePlusSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."DriveFamily" ADD CONSTRAINT "DriveFamily_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."DriveFamilyMember" ADD CONSTRAINT "DriveFamilyMember_familyId_fkey" FOREIGN KEY ("familyId") REFERENCES "public"."DriveFamily"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."DriveFamilyMember" ADD CONSTRAINT "DriveFamilyMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."DriveFamilyTrip" ADD CONSTRAINT "DriveFamilyTrip_familyId_fkey" FOREIGN KEY ("familyId") REFERENCES "public"."DriveFamily"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."DriveFamilyTrip" ADD CONSTRAINT "DriveFamilyTrip_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "public"."DriveFamilyMember"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."DriveFamilyTrip" ADD CONSTRAINT "DriveFamilyTrip_rideId_fkey" FOREIGN KEY ("rideId") REFERENCES "public"."DriveRide"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."DrivePromotionRedemption" ADD CONSTRAINT "DrivePromotionRedemption_promotionId_fkey" FOREIGN KEY ("promotionId") REFERENCES "public"."DrivePromotion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."DrivePromotionRedemption" ADD CONSTRAINT "DrivePromotionRedemption_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."DrivePromotionRedemption" ADD CONSTRAINT "DrivePromotionRedemption_rideId_fkey" FOREIGN KEY ("rideId") REFERENCES "public"."DriveRide"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

