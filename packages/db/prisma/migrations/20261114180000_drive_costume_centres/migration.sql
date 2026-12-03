CREATE TABLE "DriveCostumeCentre" (
 "id" TEXT PRIMARY KEY, "name" TEXT NOT NULL, "address" TEXT NOT NULL,
 "market" TEXT NOT NULL CHECK ("market" IN ('NG','GH')), "active" BOOLEAN NOT NULL DEFAULT true,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "DriveCostumePackage" (
 "id" TEXT PRIMARY KEY, "name" TEXT NOT NULL, "tier" TEXT NOT NULL CHECK ("tier" IN ('BASIC','STANDARD','PREMIUM')),
 "event" TEXT NOT NULL, "totalMinor" INTEGER NOT NULL CHECK ("totalMinor" BETWEEN 400000 AND 1000000 AND "totalMinor" % 2 = 0),
 "currency" TEXT NOT NULL CHECK ("currency" = 'NGN'), "vehicleClasses" TEXT[] NOT NULL,
 "approved" BOOLEAN NOT NULL DEFAULT false, "version" INTEGER NOT NULL DEFAULT 1,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "DriveCostumeStock" (
 "id" TEXT PRIMARY KEY, "centreId" TEXT NOT NULL REFERENCES "DriveCostumeCentre"("id"),
 "packageId" TEXT NOT NULL REFERENCES "DriveCostumePackage"("id"), "size" TEXT NOT NULL,
 "available" INTEGER NOT NULL DEFAULT 0 CHECK ("available" >= 0)
);
CREATE UNIQUE INDEX "DriveCostumeStock_centreId_packageId_size_key" ON "DriveCostumeStock"("centreId","packageId","size");
CREATE TABLE "DriveCostumeSlot" (
 "id" TEXT PRIMARY KEY, "centreId" TEXT NOT NULL REFERENCES "DriveCostumeCentre"("id"),
 "startsAt" TIMESTAMP(3) NOT NULL, "capacity" INTEGER NOT NULL CHECK ("capacity" > 0),
 "reserved" INTEGER NOT NULL DEFAULT 0 CHECK ("reserved" >= 0 AND "reserved" <= "capacity")
);
CREATE UNIQUE INDEX "DriveCostumeSlot_centreId_startsAt_key" ON "DriveCostumeSlot"("centreId","startsAt");
CREATE TABLE "DriveCostumeBooking" (
 "id" TEXT PRIMARY KEY, "userId" TEXT NOT NULL, "vehicleId" TEXT NOT NULL,
 "packageId" TEXT NOT NULL REFERENCES "DriveCostumePackage"("id"),
 "stockId" TEXT NOT NULL REFERENCES "DriveCostumeStock"("id"),
 "slotId" TEXT NOT NULL REFERENCES "DriveCostumeSlot"("id"), "packageVersion" INTEGER NOT NULL,
 "totalMinor" INTEGER NOT NULL, "currency" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'PAID_RESERVED',
 "version" INTEGER NOT NULL DEFAULT 1, "installedBy" TEXT, "inspectedBy" TEXT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "DriveCostumeBooking_userId_createdAt_idx" ON "DriveCostumeBooking"("userId","createdAt");
