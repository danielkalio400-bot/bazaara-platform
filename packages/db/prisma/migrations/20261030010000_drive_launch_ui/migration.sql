CREATE TABLE "DriveUserPreference" (
 "userId" TEXT NOT NULL, "role" TEXT NOT NULL, "settings" JSONB NOT NULL,
 "version" INTEGER NOT NULL DEFAULT 0, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "DriveUserPreference_pkey" PRIMARY KEY ("userId","role"),
 CONSTRAINT "DriveUserPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE "DriveSavedPlace" (
 "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "name" TEXT NOT NULL, "label" TEXT NOT NULL,
 "latitude" DOUBLE PRECISION NOT NULL, "longitude" DOUBLE PRECISION NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "DriveSavedPlace_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "DriveSavedPlace_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "DriveSavedPlace_userId_name_key" ON "DriveSavedPlace"("userId","name");
CREATE TABLE "DriveTrustedContact" (
 "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "name" TEXT NOT NULL, "phone" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "DriveTrustedContact_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "DriveTrustedContact_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "DriveTrustedContact_userId_phone_key" ON "DriveTrustedContact"("userId","phone");
