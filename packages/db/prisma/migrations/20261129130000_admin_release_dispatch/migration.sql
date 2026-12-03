CREATE TABLE "AdminReleaseRun" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "action" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "actorId" TEXT NOT NULL,
    "parentId" TEXT,
    "providerRunId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AdminReleaseRun_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AdminReleaseRun_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "AdminRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AdminReleaseRun_recordId_revision_action_key" ON "AdminReleaseRun"("recordId","revision","action");
CREATE INDEX "AdminReleaseRun_recordId_createdAt_idx" ON "AdminReleaseRun"("recordId","createdAt");
