BEGIN;
CREATE TABLE "LegalProfile" (
  "id" TEXT PRIMARY KEY,
  "operator" TEXT NOT NULL,
  "address" TEXT NOT NULL,
  "grievancePhone" TEXT NOT NULL,
  "officer" TEXT NOT NULL DEFAULT '',
  "email" TEXT NOT NULL DEFAULT '',
  "market" TEXT NOT NULL,
  "plans" TEXT NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE TABLE "LegalDocument" (
  "key" TEXT PRIMARY KEY,
  "title" TEXT NOT NULL,
  "sourcePdf" BYTEA NOT NULL,
  "sourceHash" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'DRAFT' CHECK ("status" IN ('DRAFT','IN_REVIEW','APPROVED')),
  "revision" INTEGER NOT NULL DEFAULT 1 CHECK ("revision" > 0),
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE TABLE "LegalDraft" (
  "documentKey" TEXT NOT NULL REFERENCES "LegalDocument"("key") ON DELETE RESTRICT ON UPDATE CASCADE,
  "revision" INTEGER NOT NULL CHECK ("revision" > 0),
  "content" TEXT NOT NULL,
  "contentHash" TEXT NOT NULL,
  "changeSummary" TEXT NOT NULL DEFAULT '',
  "audience" TEXT NOT NULL DEFAULT 'ALL' CHECK ("audience" IN ('ALL','OWNERS','PAID')),
  "effectiveDate" DATE,
  "requiresAcceptance" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("documentKey","revision")
);
INSERT INTO "AdminFeature" ("key","label","section","description") VALUES
  ('legal:read','View legal drafts','Legal & Privacy','Read private documents, source PDFs and review history.'),
  ('legal:edit','Edit legal drafts','Legal & Privacy','Update operator details and prepare draft documents and notices.'),
  ('legal:review','Review legal drafts','Legal & Privacy','Approve private drafts or return them for changes.');
INSERT INTO "AdminRoleGrant" ("roleKey","featureKey")
SELECT 'admin', "key" FROM "AdminFeature" WHERE "key" IN ('legal:read','legal:edit','legal:review');
COMMIT;
