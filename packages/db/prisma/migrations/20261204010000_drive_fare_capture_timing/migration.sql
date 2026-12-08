-- Existing holds retain the capture timing they were created with.
ALTER TABLE "DriveFareHold"
  ADD COLUMN "captureTiming" TEXT NOT NULL DEFAULT 'BOOKING',
  ADD COLUMN "firstCapturedAt" TIMESTAMP(3),
  ADD CONSTRAINT "DriveFareHold_captureTiming_supported"
    CHECK ("captureTiming" IN ('BOOKING', 'DRIVER_ACCEPTANCE'));
