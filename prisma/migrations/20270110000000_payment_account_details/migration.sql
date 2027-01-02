BEGIN;
ALTER TABLE "PaymentAccount" ADD COLUMN "details" JSONB NOT NULL DEFAULT '{}';
INSERT INTO "BusinessPermission" ("key","featureKey","label","updatedAt")
VALUES ('payments.accounts.qr.print','payments.accounts','View and print UPI payment QR codes',now());
INSERT INTO "PlanPermission" ("planId","permissionKey")
SELECT "planId", 'payments.accounts.qr.print' FROM "PlanPermission"
WHERE "permissionKey" IN ('payments.accounts.view','payments.receive.create')
GROUP BY "planId" HAVING count(*) = 2;
UPDATE "BusinessEntitlement"
SET "permissionKeys" = array_append("permissionKeys", 'payments.accounts.qr.print'), "updatedAt" = now()
WHERE "permissionKeys" @> ARRAY['payments.accounts.view','payments.receive.create'];
COMMIT;
