-- Additive identity security upgrade; never recreate User or its enums.
CREATE TABLE "IdentityPasskey" (
  "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "credentialId" TEXT NOT NULL,
  "publicKey" BYTEA NOT NULL, "counter" BIGINT NOT NULL DEFAULT 0,
  "transports" JSONB, "deviceType" TEXT NOT NULL, "backedUp" BOOLEAN NOT NULL,
  "nickname" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastUsedAt" TIMESTAMP(3), "revokedAt" TIMESTAMP(3),
  CONSTRAINT "IdentityPasskey_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "IdentityPasskey_credentialId_key" ON "IdentityPasskey"("credentialId");
CREATE INDEX "IdentityPasskey_userId_revokedAt_idx" ON "IdentityPasskey"("userId", "revokedAt");
ALTER TABLE "IdentityPasskey" ADD CONSTRAINT "IdentityPasskey_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE TABLE "IdentityTotp" (
  "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "secretCiphertext" TEXT NOT NULL,
  "verifiedAt" TIMESTAMP(3), "lastUsedStep" BIGINT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "IdentityTotp_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "IdentityTotp_userId_key" ON "IdentityTotp"("userId");
ALTER TABLE "IdentityTotp" ADD CONSTRAINT "IdentityTotp_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE TABLE "IdentitySecurityChallenge" (
  "id" TEXT NOT NULL, "userId" TEXT, "kind" TEXT NOT NULL, "challengeHash" TEXT NOT NULL,
  "payload" JSONB NOT NULL, "expiresAt" TIMESTAMP(3) NOT NULL, "consumedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "IdentitySecurityChallenge_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "IdentitySecurityChallenge_challengeHash_key" ON "IdentitySecurityChallenge"("challengeHash");
CREATE INDEX "IdentitySecurityChallenge_userId_kind_expiresAt_idx" ON "IdentitySecurityChallenge"("userId", "kind", "expiresAt");
CREATE INDEX "IdentitySecurityChallenge_expiresAt_idx" ON "IdentitySecurityChallenge"("expiresAt");
ALTER TABLE "IdentitySecurityChallenge" ADD CONSTRAINT "IdentitySecurityChallenge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE TABLE "IdentityTrustedDevice" (
  "id" TEXT NOT NULL, "userId" TEXT NOT NULL, "publicKey" JSONB NOT NULL,
  "keyId" TEXT NOT NULL, "nickname" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "lastUsedAt" TIMESTAMP(3), "revokedAt" TIMESTAMP(3),
  CONSTRAINT "IdentityTrustedDevice_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "IdentityTrustedDevice_keyId_key" ON "IdentityTrustedDevice"("keyId");
CREATE INDEX "IdentityTrustedDevice_userId_revokedAt_idx" ON "IdentityTrustedDevice"("userId", "revokedAt");
ALTER TABLE "IdentityTrustedDevice" ADD CONSTRAINT "IdentityTrustedDevice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE TABLE "IdentityRecoveryRequest" (
  "id" TEXT NOT NULL, "userId" TEXT, "status" TEXT NOT NULL DEFAULT 'requested',
  "referenceHash" TEXT NOT NULL, "proofHash" TEXT, "eligibleAt" TIMESTAMP(3), "expiresAt" TIMESTAMP(3) NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "approvedAt" TIMESTAMP(3), "completedAt" TIMESTAMP(3), "payload" JSONB NOT NULL,
  CONSTRAINT "IdentityRecoveryRequest_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "IdentityRecoveryRequest_referenceHash_key" ON "IdentityRecoveryRequest"("referenceHash");
CREATE INDEX "IdentityRecoveryRequest_userId_status_idx" ON "IdentityRecoveryRequest"("userId", "status");
CREATE INDEX "IdentityRecoveryRequest_expiresAt_idx" ON "IdentityRecoveryRequest"("expiresAt");
ALTER TABLE "IdentityRecoveryRequest" ADD CONSTRAINT "IdentityRecoveryRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
