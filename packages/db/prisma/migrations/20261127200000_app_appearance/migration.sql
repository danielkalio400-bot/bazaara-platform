CREATE TABLE "AppAppearance" (
    "market" TEXT NOT NULL,
    "appId" TEXT NOT NULL,
    "palette" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AppAppearance_pkey" PRIMARY KEY ("market", "appId")
);
