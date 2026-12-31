CREATE TABLE "BusinessRole" (
  "id" TEXT PRIMARY KEY, "businessId" TEXT NOT NULL REFERENCES "Business"("id") ON DELETE CASCADE,
  "name" TEXT NOT NULL, "permissionKeys" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "BusinessRole_businessId_name_key" ON "BusinessRole"("businessId", "name");
CREATE UNIQUE INDEX "BusinessRole_businessId_id_key" ON "BusinessRole"("businessId", "id");
CREATE TABLE "BusinessMember" (
  "id" TEXT PRIMARY KEY, "businessId" TEXT NOT NULL REFERENCES "Business"("id") ON DELETE CASCADE,
  "roleId" TEXT NOT NULL, "email" TEXT NOT NULL, "userId" TEXT REFERENCES "User"("id") ON DELETE SET NULL,
  "status" TEXT NOT NULL DEFAULT 'INVITED' CHECK ("status" IN ('INVITED','ACTIVE','SUSPENDED')),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  FOREIGN KEY ("businessId", "roleId") REFERENCES "BusinessRole"("businessId", "id") ON DELETE RESTRICT
);
CREATE UNIQUE INDEX "BusinessMember_businessId_email_key" ON "BusinessMember"("businessId","email");
CREATE UNIQUE INDEX "BusinessMember_businessId_userId_key" ON "BusinessMember"("businessId","userId");
CREATE INDEX "BusinessMember_email_status_idx" ON "BusinessMember"("email","status");
CREATE INDEX "BusinessMember_userId_status_idx" ON "BusinessMember"("userId","status");
CREATE TABLE "BusinessTeamAudit" (
  "id" TEXT PRIMARY KEY, "businessId" TEXT NOT NULL REFERENCES "Business"("id") ON DELETE CASCADE,
  "actorId" TEXT NOT NULL, "action" TEXT NOT NULL, "detail" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "BusinessTeamAudit_businessId_createdAt_idx" ON "BusinessTeamAudit"("businessId","createdAt");
UPDATE "BusinessPermission" SET "planned" = FALSE, "updatedAt" = CURRENT_TIMESTAMP WHERE "featureKey" IN ('business.users','business.roles','business.audit');
UPDATE "BusinessFeature" SET "description" = 'Manage invited and active business members.', "updatedAt" = CURRENT_TIMESTAMP WHERE "key" = 'business.users';
UPDATE "BusinessFeature" SET "description" = 'Configure business-specific employee roles.', "updatedAt" = CURRENT_TIMESTAMP WHERE "key" = 'business.roles';
ALTER TABLE "CatalogItem" ADD COLUMN "teamBusinessId" TEXT REFERENCES "Business"("id") ON DELETE SET NULL;
ALTER TABLE "Customer" ADD COLUMN "teamBusinessId" TEXT REFERENCES "Business"("id") ON DELETE SET NULL;
CREATE INDEX "CatalogItem_teamBusinessId_idx" ON "CatalogItem"("teamBusinessId");
CREATE INDEX "Customer_teamBusinessId_idx" ON "Customer"("teamBusinessId");
