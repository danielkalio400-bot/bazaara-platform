ALTER TABLE "LogisticsBooking" ALTER COLUMN "platformFeeBps" SET DEFAULT 1000;
CREATE TABLE "LogisticsV2Record" ("kind" TEXT NOT NULL,"id" TEXT NOT NULL,"ownerId" TEXT,"revision" INTEGER NOT NULL DEFAULT 1,"payload" JSONB NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" TIMESTAMP(3) NOT NULL,PRIMARY KEY("kind","id"));
CREATE INDEX "LogisticsV2Record_kind_ownerId_createdAt_idx" ON "LogisticsV2Record"("kind","ownerId","createdAt");
CREATE TABLE "LogisticsV2Audit" ("id" TEXT NOT NULL PRIMARY KEY,"orderId" TEXT,"actorId" TEXT NOT NULL,"type" TEXT NOT NULL,"payload" JSONB NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX "LogisticsV2Audit_orderId_createdAt_idx" ON "LogisticsV2Audit"("orderId","createdAt");
