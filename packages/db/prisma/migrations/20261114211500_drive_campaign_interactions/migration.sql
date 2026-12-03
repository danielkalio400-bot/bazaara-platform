CREATE TABLE "DriveCampaignInteraction" (
 "campaignId" TEXT NOT NULL REFERENCES "DriveCampaign"("id"), "userId" TEXT NOT NULL,
 "role" TEXT NOT NULL CHECK ("role" IN ('RIDER','DRIVER')),
 "claimedAt" TIMESTAMP(3) NOT NULL, "viewedAt" TIMESTAMP(3), "dismissedAt" TIMESTAMP(3), "clickedAt" TIMESTAMP(3),
 PRIMARY KEY ("campaignId","userId","role")
);
