CREATE TABLE "BChatRecord" (
  "id" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "ownerUserId" TEXT NOT NULL,
  "scopeId" TEXT,
  "memberIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "data" JSONB NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 0,
  "expiresAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BChatRecord_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "BChatRecord_kind_scopeId_createdAt_idx" ON "BChatRecord"("kind", "scopeId", "createdAt");
CREATE INDEX "BChatRecord_ownerUserId_kind_idx" ON "BChatRecord"("ownerUserId", "kind");
CREATE INDEX "BChatRecord_expiresAt_idx" ON "BChatRecord"("expiresAt");
CREATE INDEX "BChatRecord_memberIds_idx" ON "BChatRecord" USING GIN ("memberIds");
