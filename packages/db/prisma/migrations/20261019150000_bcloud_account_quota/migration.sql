-- BAZID_BCLOUD_BULK01 — quota, upload reservations, and object metadata.
CREATE TABLE "BCloudAccount" (
  "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "tier" TEXT NOT NULL DEFAULT 'FREE',
  "quotaBytes" BIGINT NOT NULL DEFAULT 5368709120,
  "usedBytes" BIGINT NOT NULL DEFAULT 0, "reservedBytes" BIGINT NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BCloudAccount_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "BCloudAccount_userId_key" UNIQUE ("userId"),
  CONSTRAINT "BCloudAccount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "BCloudAccount_nonnegative" CHECK ("quotaBytes" >= 0 AND "usedBytes" >= 0 AND "reservedBytes" >= 0),
  CONSTRAINT "BCloudAccount_within_quota" CHECK ("usedBytes" + "reservedBytes" <= "quotaBytes")
);
CREATE TABLE "BCloudUpload" (
  "id" TEXT NOT NULL, "accountId" TEXT NOT NULL, "storageKey" TEXT NOT NULL,
  "fileName" TEXT NOT NULL, "contentType" TEXT NOT NULL, "category" TEXT NOT NULL DEFAULT 'FILE',
  "sizeBytes" BIGINT NOT NULL, "status" TEXT NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "expiresAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BCloudUpload_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "BCloudUpload_storageKey_key" UNIQUE ("storageKey"),
  CONSTRAINT "BCloudUpload_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "BCloudAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "BCloudUpload_positive_size" CHECK ("sizeBytes" > 0),
  CONSTRAINT "BCloudUpload_status_check" CHECK ("status" IN ('PENDING', 'COMPLETE', 'EXPIRED'))
);
CREATE INDEX "BCloudUpload_accountId_status_expiresAt_idx" ON "BCloudUpload"("accountId", "status", "expiresAt");
CREATE TABLE "BCloudObject" (
  "id" TEXT NOT NULL, "accountId" TEXT NOT NULL, "storageKey" TEXT NOT NULL, "bucket" TEXT NOT NULL,
  "fileName" TEXT NOT NULL, "contentType" TEXT NOT NULL, "category" TEXT NOT NULL DEFAULT 'FILE',
  "sizeBytes" BIGINT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BCloudObject_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "BCloudObject_storageKey_key" UNIQUE ("storageKey"),
  CONSTRAINT "BCloudObject_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "BCloudAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "BCloudObject_positive_size" CHECK ("sizeBytes" > 0)
);
CREATE INDEX "BCloudObject_accountId_createdAt_idx" ON "BCloudObject"("accountId", "createdAt");
