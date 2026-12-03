CREATE TABLE "DriveDocumentVault" (
    "userId" TEXT PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE,
    "pinSalt" TEXT NOT NULL,
    "pinHash" TEXT NOT NULL,
    "failedAttempts" INTEGER NOT NULL DEFAULT 0,
    "blockedUntil" TIMESTAMP(3),
    "unlockHash" TEXT,
    "unlockSessionId" TEXT,
    "unlockUntil" TIMESTAMP(3)
);
