BEGIN;
CREATE TABLE "PaymentAccount" (
  "id" TEXT PRIMARY KEY,
  "businessId" TEXT NOT NULL REFERENCES "Business" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "name" TEXT NOT NULL CHECK (length(trim("name")) BETWEEN 1 AND 80),
  "kind" TEXT NOT NULL CHECK ("kind" IN ('CASH','UPI','BANK','WALLET','OTHER')),
  "currency" TEXT NOT NULL DEFAULT 'INR' CHECK ("currency" IN ('INR','USD','EUR','GBP')),
  "archived" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  UNIQUE ("businessId","id")
);
CREATE UNIQUE INDEX "PaymentAccount_business_name" ON "PaymentAccount" ("businessId", lower("name"));
CREATE TABLE "AccountEntry" (
  "id" TEXT PRIMARY KEY,
  "accountId" TEXT NOT NULL REFERENCES "PaymentAccount" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "date" TEXT NOT NULL,
  "direction" TEXT NOT NULL CHECK ("direction" IN ('CREDIT','DEBIT')),
  "amountMinor" BIGINT NOT NULL CHECK ("amountMinor" > 0),
  "description" TEXT NOT NULL,
  "reference" TEXT NOT NULL DEFAULT '',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "AccountEntry_accountId_date_idx" ON "AccountEntry" ("accountId","date");
ALTER TABLE "PaymentReceipt" ADD COLUMN "accountId" TEXT;
ALTER TABLE "PaymentReceipt" ADD CONSTRAINT "PaymentReceipt_businessId_accountId_fkey"
  FOREIGN KEY ("businessId","accountId") REFERENCES "PaymentAccount" ("businessId","id")
  ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "PaymentReceipt_businessId_accountId_idx" ON "PaymentReceipt" ("businessId","accountId");
INSERT INTO "PaymentAccount" ("id","businessId","name","kind","updatedAt")
SELECT gen_random_uuid()::text, b.id, a.name, a.kind, now()
FROM "Business" b CROSS JOIN (VALUES ('Cash','CASH'),('UPI','UPI'),('Bank Account','BANK')) a(name,kind);

INSERT INTO "BusinessFeature" ("key","label","section","updatedAt") VALUES
  ('payments.accounts','Payment accounts','Payments',now()),
  ('reports.account_ledger','Account ledger','Reports',now());
INSERT INTO "BusinessPermission" ("key","featureKey","label","updatedAt") VALUES
  ('payments.accounts.view','payments.accounts','View accounts and balances',now()),
  ('payments.accounts.create','payments.accounts','Create accounts',now()),
  ('payments.accounts.edit','payments.accounts','Edit and archive accounts',now()),
  ('payments.accounts.entry.create','payments.accounts','Record standalone entries',now()),
  ('payments.accounts.entry.edit','payments.accounts','Edit standalone entries',now()),
  ('payments.accounts.assign','payments.accounts','Assign payments to accounts',now()),
  ('reports.account_ledger.view','reports.account_ledger','View',now()),
  ('reports.account_ledger.print','reports.account_ledger','Print or save PDF',now()),
  ('reports.account_ledger.download','reports.account_ledger','Download PDF',now()),
  ('reports.account_ledger.export_csv','reports.account_ledger','Export CSV',now()),
  ('reports.account_ledger.email','reports.account_ledger','Prepare email summary',now());
-- Extend existing plans with payment history, preserving the corresponding export restrictions.
CREATE TEMP TABLE account_grants(old_key text, new_key text) ON COMMIT DROP;
INSERT INTO account_grants VALUES
  ('payments.history.view','payments.accounts.view'),
  ('payments.history.view','payments.accounts.create'),
  ('payments.history.view','payments.accounts.edit'),
  ('payments.history.view','payments.accounts.entry.create'),
  ('payments.history.view','payments.accounts.entry.edit'),
  ('payments.history.view','payments.accounts.assign'),
  ('payments.history.view','reports.account_ledger.view'),
  ('reports.cash_flow.print','reports.account_ledger.print'),
  ('reports.cash_flow.download','reports.account_ledger.download'),
  ('reports.cash_flow.export_csv','reports.account_ledger.export_csv'),
  ('reports.cash_flow.email','reports.account_ledger.email');
INSERT INTO "PlanPermission" ("planId","permissionKey")
SELECT p."planId", g.new_key FROM "PlanPermission" p JOIN account_grants g ON p."permissionKey"=g.old_key
WHERE EXISTS (SELECT 1 FROM "PlanPermission" h WHERE h."planId"=p."planId" AND h."permissionKey"='payments.history.view');
UPDATE "BusinessEntitlement" e SET "permissionKeys" = array_cat(e."permissionKeys",
  ARRAY(SELECT g.new_key FROM account_grants g WHERE g.old_key=ANY(e."permissionKeys"))),
  "updatedAt"=now()
WHERE 'payments.history.view'=ANY(e."permissionKeys");
COMMIT;
