-- Trip labels affect history and receipts only, never the payer or fare.
ALTER TABLE "DriveRide" ADD COLUMN "tripPurpose" TEXT NOT NULL DEFAULT 'PERSONAL';
ALTER TABLE "DriveRide" ADD CONSTRAINT "DriveRide_tripPurpose_check" CHECK ("tripPurpose" IN ('PERSONAL', 'WORK'));
