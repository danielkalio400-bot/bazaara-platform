-- Optional attributes preserve existing immutable user IDs and accounts.
ALTER TABLE "User"
  ADD COLUMN "handle" TEXT,
  ADD COLUMN "firstName" TEXT,
  ADD COLUMN "lastName" TEXT,
  ADD COLUMN "birthDate" DATE,
  ADD COLUMN "region" TEXT;

CREATE UNIQUE INDEX "User_handle_key" ON "User"("handle");

-- Only one-way hashes are stored; plaintext recovery codes are shown once.
CREATE TABLE "IdentityRecoveryCode" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "codeHash" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "usedAt" TIMESTAMP(3),
  CONSTRAINT "IdentityRecoveryCode_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "IdentityRecoveryCode_codeHash_key" ON "IdentityRecoveryCode"("codeHash");
CREATE INDEX "IdentityRecoveryCode_userId_usedAt_idx" ON "IdentityRecoveryCode"("userId", "usedAt");
ALTER TABLE "IdentityRecoveryCode" ADD CONSTRAINT "IdentityRecoveryCode_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
