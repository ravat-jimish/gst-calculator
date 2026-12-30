ALTER TABLE "SubscriptionPlan" ADD COLUMN "customerVisible" BOOLEAN NOT NULL DEFAULT true;

-- Plans created and assigned together were custom business templates.
UPDATE "SubscriptionPlan" p SET "customerVisible" = false
WHERE EXISTS (
  SELECT 1 FROM "AdminAuditLog" created
  JOIN "AdminAuditLog" assigned ON assigned."createdAt" = created."createdAt"
    AND assigned."actorId" = created."actorId"
    AND assigned."action" = 'BUSINESS_PLAN_ASSIGNED'
    AND assigned."detail" LIKE '% · created and assigned'
  WHERE created."action" = 'PLAN_CREATED' AND created."targetId" = p."id"
);

CREATE TABLE "PlanUpgradeRequest" (
  "businessId" TEXT PRIMARY KEY REFERENCES "Business"("id") ON DELETE CASCADE,
  "planId" TEXT NOT NULL REFERENCES "SubscriptionPlan"("id") ON DELETE RESTRICT,
  "planRevision" INTEGER NOT NULL,
  "assignmentRevision" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "PlanUpgradeRequest_planId_idx" ON "PlanUpgradeRequest"("planId");
