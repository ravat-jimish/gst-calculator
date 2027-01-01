BEGIN;
CREATE TABLE "LegalRelease" (
  "documentKey" TEXT NOT NULL REFERENCES "LegalDocument"("key") ON DELETE RESTRICT ON UPDATE RESTRICT,
  "revision" INTEGER NOT NULL CHECK ("revision" > 0),
  "title" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "contentHash" TEXT NOT NULL,
  "changeSummary" TEXT NOT NULL,
  "audience" TEXT NOT NULL CHECK ("audience" IN ('ALL','OWNERS','PAID')),
  "requiresAcceptance" BOOLEAN NOT NULL,
  "effectiveDate" DATE NOT NULL,
  "publishedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "approvedBy" TEXT NOT NULL,
  "publishedBy" TEXT NOT NULL,
  PRIMARY KEY ("documentKey", "revision"),
  UNIQUE ("documentKey", "effectiveDate")
);

CREATE FUNCTION reject_legal_release_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Published legal versions are immutable. Publish a new revision instead.';
END;
$$;
CREATE TRIGGER immutable_legal_release
BEFORE UPDATE OR DELETE OR TRUNCATE ON "LegalRelease"
FOR EACH STATEMENT EXECUTE FUNCTION reject_legal_release_mutation();

INSERT INTO "AdminFeature" ("key","label","section","description") VALUES
  ('legal:publish','Publish legal policies','Legal & Privacy','Make an approved version publicly accessible and preserve its permanent link.');
INSERT INTO "AdminRoleGrant" ("roleKey","featureKey") VALUES ('admin','legal:publish');
COMMIT;
