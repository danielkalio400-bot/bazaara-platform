ALTER TABLE "DriveCancellationChallenge" ADD COLUMN IF NOT EXISTS "lockLevel" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "DriveCancellationChallenge" ADD COLUMN IF NOT EXISTS "lockedUntil" TIMESTAMP(3);
-- Convert an existing old-policy lock once; fresh and escalated locks are preserved on reruns.
UPDATE "DriveCancellationChallenge"
SET "attempts" = 3, "lockLevel" = 1, "lockedUntil" = "updatedAt" + INTERVAL '1 minute'
WHERE "attempts" >= 5 AND "lockLevel" = 0 AND "lockedUntil" IS NULL AND "usedAt" IS NULL;
