-- Additive only: existing recordings, approval versions and audit history remain intact.
ALTER TABLE "DriveSeasonalAudio" ADD COLUMN "playbackPolicy" JSONB;
