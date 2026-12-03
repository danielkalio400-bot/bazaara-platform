CREATE TABLE "AdminRecord" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "appId" TEXT NOT NULL,
    "market" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "payload" JSONB NOT NULL,
    "submittedBy" TEXT,
    "approvedBy" TEXT,
    "publishedVersion" INTEGER,
    "publishedTitle" TEXT,
    "publishedPayload" JSONB,
    "publishAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AdminRecord_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AdminRevision" (
    "recordId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "actorId" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AdminRevision_pkey" PRIMARY KEY ("recordId", "version"),
    CONSTRAINT "AdminRevision_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "AdminRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "AdminRecord_kind_updatedAt_idx" ON "AdminRecord"("kind", "updatedAt");
CREATE INDEX "AdminRecord_kind_market_appId_publishAt_idx" ON "AdminRecord"("kind", "market", "appId", "publishAt");
