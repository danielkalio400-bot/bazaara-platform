CREATE TABLE "DriveCampaign" (
 "id" TEXT PRIMARY KEY, "market" TEXT NOT NULL CHECK ("market" IN ('NG','GH')),
 "event" TEXT NOT NULL, "audience" TEXT NOT NULL CHECK ("audience" IN ('RIDER','DRIVER','BOTH')),
 "kind" TEXT NOT NULL CHECK ("kind" IN ('GREETING','PROMOTION','GAME','PROGRAMME')),
 "title" TEXT NOT NULL, "body" TEXT NOT NULL, "terms" TEXT NOT NULL, "websitePath" TEXT NOT NULL,
 "startsAt" TIMESTAMP(3) NOT NULL, "endsAt" TIMESTAMP(3) NOT NULL CHECK ("endsAt" > "startsAt"),
 "state" TEXT NOT NULL DEFAULT 'DRAFT' CHECK ("state" IN ('DRAFT','APPROVED','WITHDRAWN')),
 "version" INTEGER NOT NULL DEFAULT 1, "authoredBy" TEXT NOT NULL, "approvedBy" TEXT, "reason" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "DriveCampaign_market_state_startsAt_endsAt_idx" ON "DriveCampaign"("market","state","startsAt","endsAt");
CREATE TABLE "DriveCampaignDelivery" (
 "campaignId" TEXT NOT NULL REFERENCES "DriveCampaign"("id"), "userId" TEXT NOT NULL, "role" TEXT NOT NULL,
 "notificationId" TEXT NOT NULL, "deliveredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY ("campaignId","userId","role")
);
