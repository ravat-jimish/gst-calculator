BEGIN;
ALTER TABLE "User"
  ADD COLUMN "onboardingStep" TEXT NOT NULL DEFAULT 'welcome',
  ADD COLUMN "onboardingDraft" JSONB,
  ADD COLUMN "onboardingRevision" INTEGER NOT NULL DEFAULT 0,
  ADD CONSTRAINT "User_onboardingStep_check" CHECK (
    "onboardingStep" IN ('welcome', 'profile', 'business', 'settings', 'review', 'complete')
  );

-- Existing owners and team members have already entered the workspace.
UPDATE "User" u SET "onboardingStep" = 'complete'
WHERE EXISTS (SELECT 1 FROM "Business" b WHERE b."ownerId" = u.id)
   OR EXISTS (SELECT 1 FROM "BusinessMember" m WHERE m."userId" = u.id AND m.status = 'ACTIVE');
COMMIT;
