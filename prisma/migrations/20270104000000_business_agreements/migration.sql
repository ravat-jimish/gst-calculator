CREATE TABLE "BusinessRepresentative" (
    "businessId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "designatedById" TEXT NOT NULL,
    "designatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BusinessRepresentative_pkey" PRIMARY KEY ("businessId", "userId")
);

CREATE TABLE "BusinessLegalAcceptance" (
    "businessId" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "acceptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acceptedById" TEXT NOT NULL,
    "acceptedByEmail" TEXT NOT NULL,
    "acceptedByRole" TEXT NOT NULL,
    CONSTRAINT "BusinessLegalAcceptance_pkey" PRIMARY KEY ("businessId", "version")
);

CREATE INDEX "BusinessLegalAcceptance_acceptedById_acceptedAt_idx"
    ON "BusinessLegalAcceptance"("acceptedById", "acceptedAt");

ALTER TABLE "BusinessRepresentative" ADD CONSTRAINT "BusinessRepresentative_businessId_fkey"
    FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "BusinessRepresentative" ADD CONSTRAINT "BusinessRepresentative_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "PolicyAcknowledgement"
    ("userId", "policyKey", "version", "acknowledgedAt", "method")
SELECT acceptance."userId",
       policy."policyKey",
       'legacy:' || acceptance."revision",
       acceptance."acceptedAt",
       acceptance."method"
FROM "LegalAcceptance" AS acceptance
CROSS JOIN (VALUES ('terms'), ('privacy')) AS policy("policyKey")
ON CONFLICT ("userId", "policyKey", "version") DO NOTHING;

