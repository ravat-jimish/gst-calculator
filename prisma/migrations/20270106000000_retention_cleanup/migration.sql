CREATE TABLE "RetainedLegalAcceptance" (
    "id" TEXT NOT NULL,
    "sourceDigest" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "policyKey" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "acceptedByEmail" TEXT NOT NULL,
    "emailVerified" BOOLEAN,
    "acceptedByRole" TEXT,
    "acceptedAt" TIMESTAMP(3) NOT NULL,
    "method" TEXT,
    "retainedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "retentionExpiresAt" TIMESTAMP(3),

    CONSTRAINT "RetainedLegalAcceptance_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RetainedLegalAcceptance_sourceDigest_key"
ON "RetainedLegalAcceptance"("sourceDigest");

CREATE INDEX "RetainedLegalAcceptance_retentionExpiresAt_idx"
ON "RetainedLegalAcceptance"("retentionExpiresAt");

CREATE TABLE "RetainedBillingRecord" (
    "id" TEXT NOT NULL,
    "sourceDigest" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "ownerEmail" TEXT NOT NULL,
    "businessName" TEXT,
    "gstin" TEXT,
    "payload" TEXT NOT NULL,
    "cloudinaryPublicIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "retainedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "retentionExpiresAt" TIMESTAMP(3),

    CONSTRAINT "RetainedBillingRecord_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RetainedBillingRecord_sourceDigest_key"
ON "RetainedBillingRecord"("sourceDigest");

CREATE INDEX "RetainedBillingRecord_retentionExpiresAt_idx"
ON "RetainedBillingRecord"("retentionExpiresAt");

ALTER TABLE "BusinessMember" ADD COLUMN "expiresAt" TIMESTAMP(3);
ALTER TABLE "User"
ADD COLUMN "deletionCleanupAttemptedAt" TIMESTAMP(3),
ADD COLUMN "deletionCleanupAttempts" INTEGER NOT NULL DEFAULT 0;

UPDATE "BusinessMember"
SET "expiresAt" = "createdAt" + INTERVAL '30 days'
WHERE "status" = 'INVITED';

CREATE INDEX "BusinessMember_status_expiresAt_idx"
ON "BusinessMember"("status", "expiresAt");
