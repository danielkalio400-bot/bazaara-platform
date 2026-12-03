CREATE TABLE "DriveCancellationChallenge" (
"id" TEXT NOT NULL PRIMARY KEY, "rideId" TEXT NOT NULL, "userId" TEXT NOT NULL, "role" TEXT NOT NULL, "codeHash" TEXT NOT NULL, "nonce" TEXT NOT NULL, "reasonCode" TEXT NOT NULL, "reason" TEXT NOT NULL, "feeMinor" BIGINT NOT NULL, "expiresAt" TIMESTAMP(3) NOT NULL, "attempts" INTEGER NOT NULL DEFAULT 0, "usedAt" TIMESTAMP(3), "notificationId" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
CONSTRAINT "DriveCancellationChallenge_rideId_fkey" FOREIGN KEY ("rideId") REFERENCES "DriveRide"("id") ON DELETE CASCADE ON UPDATE CASCADE,
CONSTRAINT "DriveCancellationChallenge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
CONSTRAINT "DriveCancellationChallenge_notificationId_fkey" FOREIGN KEY ("notificationId") REFERENCES "Notification"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "DriveCancellationChallenge_rideId_userId_key" ON "DriveCancellationChallenge"("rideId", "userId");
CREATE INDEX "DriveCancellationChallenge_userId_role_expiresAt_idx" ON "DriveCancellationChallenge"("userId", "role", "expiresAt");
