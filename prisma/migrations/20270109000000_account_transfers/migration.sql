BEGIN;
CREATE UNIQUE INDEX "PaymentAccount_businessId_id_currency_key"
  ON "PaymentAccount" ("businessId", "id", "currency");

CREATE TABLE "AccountTransfer" (
  "id" TEXT PRIMARY KEY,
  "businessId" TEXT NOT NULL,
  "sourceId" TEXT NOT NULL,
  "destinationId" TEXT NOT NULL,
  "currency" TEXT NOT NULL,
  "date" TEXT NOT NULL,
  "amountMinor" BIGINT NOT NULL CHECK ("amountMinor" > 0),
  "reference" TEXT NOT NULL DEFAULT '',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ("sourceId" <> "destinationId"),
  FOREIGN KEY ("businessId", "sourceId", "currency")
    REFERENCES "PaymentAccount" ("businessId", "id", "currency") ON DELETE CASCADE ON UPDATE RESTRICT,
  FOREIGN KEY ("businessId", "destinationId", "currency")
    REFERENCES "PaymentAccount" ("businessId", "id", "currency") ON DELETE CASCADE ON UPDATE RESTRICT
);
CREATE INDEX "AccountTransfer_businessId_sourceId_date_idx" ON "AccountTransfer" ("businessId", "sourceId", "date");
CREATE INDEX "AccountTransfer_businessId_destinationId_date_idx" ON "AccountTransfer" ("businessId", "destinationId", "date");

INSERT INTO "BusinessPermission" ("key","featureKey","label","updatedAt")
VALUES ('payments.accounts.transfer','payments.accounts','Transfer money between accounts',now());
INSERT INTO "PlanPermission" ("planId", "permissionKey")
SELECT "planId", 'payments.accounts.transfer'
FROM "PlanPermission"
WHERE "permissionKey" IN ('payments.accounts.view','payments.receive.create','payments.pay.create')
GROUP BY "planId" HAVING count(*) = 3;
UPDATE "BusinessEntitlement"
SET "permissionKeys" = array_append("permissionKeys", 'payments.accounts.transfer'), "updatedAt" = now()
WHERE "permissionKeys" @> ARRAY['payments.accounts.view','payments.receive.create','payments.pay.create'];
COMMIT;
