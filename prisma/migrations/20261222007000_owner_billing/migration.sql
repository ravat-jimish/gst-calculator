BEGIN;

CREATE TABLE "BillingAccount" (
  "ownerId" TEXT PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "planId" TEXT REFERENCES "SubscriptionPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "reviewRequired" BOOLEAN NOT NULL DEFAULT false,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "BillingAccount_planId_idx" ON "BillingAccount"("planId");

ALTER TABLE "PlanUpgradeRequest" ADD COLUMN "accountOwnerId" TEXT
  REFERENCES "BillingAccount"("ownerId") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE UNIQUE INDEX "PlanUpgradeRequest_accountOwnerId_key" ON "PlanUpgradeRequest"("accountOwnerId");

-- Keep the existing entitlement rows intact, including legacy account overrides.
WITH owners AS (
  SELECT b."ownerId", min(e."planId") AS plan,
    count(DISTINCT e."planId") > 1
    OR (count(e."planId") > 0 AND count(e."planId") <> count(*))
    OR count(r."businessId") > 1
    OR bool_or(coalesce(e."permissionOverrides" ? 'business.create', false))
    OR bool_or(coalesce(e."limitOverrides" ? 'businesses', false))
    OR bool_or(r."businessId" IS NOT NULL AND r."assignmentRevision" <>
      coalesce(to_char(e."updatedAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), '')) AS review
  FROM "Business" b
  LEFT JOIN "BusinessEntitlement" e ON e."businessId" = b.id
  LEFT JOIN "PlanUpgradeRequest" r ON r."businessId" = b.id
  GROUP BY b."ownerId"
)
INSERT INTO "BillingAccount" ("ownerId", "planId", "reviewRequired", "updatedAt")
SELECT "ownerId", CASE WHEN NOT review THEN plan END, review, CURRENT_TIMESTAMP AT TIME ZONE 'UTC'
FROM owners;

-- Conflicting requests remain attached to their original businesses for admin review.
UPDATE "PlanUpgradeRequest" r
SET "accountOwnerId" = a."ownerId",
    "assignmentRevision" = to_char(a."updatedAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
FROM "Business" b JOIN "BillingAccount" a ON b."ownerId" = a."ownerId"
WHERE b.id = r."businessId" AND NOT a."reviewRequired";

COMMIT;
