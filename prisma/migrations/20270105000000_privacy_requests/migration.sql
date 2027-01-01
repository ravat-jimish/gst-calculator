ALTER TABLE "User"
    ADD COLUMN "closureRequestedAt" TIMESTAMP(3),
    ADD COLUMN "deletionScheduledAt" TIMESTAMP(3),
    ADD COLUMN "closureSkipExport" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "User_deletionScheduledAt_idx"
    ON "User"("deletionScheduledAt");

CREATE TABLE "PrivacyRequest" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verifiedAt" TIMESTAMP(3),
    "verificationMethod" TEXT NOT NULL,
    "exportUntil" TIMESTAMP(3),
    "skippedExportWindow" BOOLEAN NOT NULL DEFAULT false,
    "completedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    CONSTRAINT "PrivacyRequest_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PrivacyRequest_userId_createdAt_idx"
    ON "PrivacyRequest"("userId", "createdAt");

ALTER TABLE "PrivacyRequest"
    ADD CONSTRAINT "PrivacyRequest_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
