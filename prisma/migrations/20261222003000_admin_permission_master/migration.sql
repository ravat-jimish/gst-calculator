-- CreateTable
CREATE TABLE "AdminFeature" (
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "section" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "AdminFeature_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "AdminRoleDefinition" (
    "key" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdminRoleDefinition_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "AdminRoleGrant" (
    "roleKey" TEXT NOT NULL,
    "featureKey" TEXT NOT NULL,

    CONSTRAINT "AdminRoleGrant_pkey" PRIMARY KEY ("roleKey","featureKey")
);

-- CreateIndex
CREATE UNIQUE INDEX "AdminRoleDefinition_label_key" ON "AdminRoleDefinition"("label");

-- CreateIndex
CREATE INDEX "AdminRoleGrant_featureKey_idx" ON "AdminRoleGrant"("featureKey");

-- AddForeignKey
ALTER TABLE "AdminRoleGrant" ADD CONSTRAINT "AdminRoleGrant_roleKey_fkey" FOREIGN KEY ("roleKey") REFERENCES "AdminRoleDefinition"("key") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdminRoleGrant" ADD CONSTRAINT "AdminRoleGrant_featureKey_fkey" FOREIGN KEY ("featureKey") REFERENCES "AdminFeature"("key") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Preserve the permission matrix of the original platform roles.
INSERT INTO "AdminFeature" ("key", "label", "section", "description") VALUES
  ('overview:read', 'View platform overview', 'Dashboard', 'View platform account and business totals.'),
  ('users:read', 'View customer accounts', 'Users', 'Open the user directory and user details.'),
  ('users:manage', 'Suspend or reactivate customer accounts', 'Users', 'Change customer account access and revoke sessions on suspension.'),
  ('businesses:read', 'View registered businesses', 'Businesses', 'Open the business directory and registration details.'),
  ('businesses:manage', 'Suspend or reactivate businesses', 'Businesses', 'Change access to individual business registrations.'),
  ('administrators:manage', 'Manage administrator accounts and roles', 'Platform security', 'Assign roles and manage administrator accounts.'),
  ('roles:manage', 'Manage permission master and role definitions', 'Platform security', 'Edit permissions and roles.'),
  ('audit:read', 'View administrative audit history', 'Audit', 'View recorded administrative activity.');

INSERT INTO "AdminRoleDefinition" ("key", "label", "description", "updatedAt") VALUES
  ('admin', 'Super Admin', 'Full platform control', CURRENT_TIMESTAMP),
  ('administrator', 'Administrator', 'Manage customer accounts and businesses', CURRENT_TIMESTAMP),
  ('support', 'Support', 'View account and business information', CURRENT_TIMESTAMP),
  ('finance', 'Finance', 'View platform and business information', CURRENT_TIMESTAMP);

INSERT INTO "AdminRoleGrant" ("roleKey", "featureKey") SELECT 'admin', "key" FROM "AdminFeature";
INSERT INTO "AdminRoleGrant" ("roleKey", "featureKey") VALUES
  ('administrator', 'overview:read'), ('administrator', 'users:read'), ('administrator', 'users:manage'), ('administrator', 'businesses:read'), ('administrator', 'businesses:manage'), ('administrator', 'audit:read'),
  ('support', 'overview:read'), ('support', 'users:read'), ('support', 'businesses:read'),
  ('finance', 'overview:read'), ('finance', 'businesses:read');
