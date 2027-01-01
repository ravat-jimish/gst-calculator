import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import {
  legalRevision,
  privacyPath,
  termsPath,
  type PolicyConsentVersions,
} from "@/lib/legal";
import { policyVersionPath, todayForPolicies } from "@/lib/legal-releases";

const consentPolicies = [
  { key: "terms", legacyPath: termsPath },
  { key: "privacy", legacyPath: privacyPath },
] as const;

export async function activeConsentPolicies() {
  const today = todayForPolicies();
  const policies = await Promise.all(
    consentPolicies.map(async ({ key, legacyPath }) => {
      const release = await db.legalRelease.findFirst({
        where: { documentKey: key, effectiveDate: { lte: today } },
        orderBy: { effectiveDate: "desc" },
        select: { revision: true },
      });
      return {
        key,
        version: release
          ? `release:${release.revision}`
          : `legacy:${legalRevision}`,
        href: release ? policyVersionPath(key, release.revision) : legacyPath,
      };
    }),
  );
  return {
    terms: policies[0],
    privacy: policies[1],
  };
}

export async function activeConsentVersions(): Promise<PolicyConsentVersions> {
  const policies = await activeConsentPolicies();
  return { terms: policies.terms.version, privacy: policies.privacy.version };
}

export function matchesConsentVersions(
  supplied: PolicyConsentVersions,
  active: PolicyConsentVersions,
) {
  return supplied.terms === active.terms && supplied.privacy === active.privacy;
}

type LegalStore = Pick<Prisma.TransactionClient, "legalRelease">;

export async function effectiveDpaPolicy(tx: LegalStore = db) {
  const release = await tx.legalRelease.findFirst({
    where: { documentKey: "dpa", effectiveDate: { lte: todayForPolicies() } },
    orderBy: { effectiveDate: "desc" },
    select: {
      revision: true,
      title: true,
      effectiveDate: true,
      requiresAcceptance: true,
    },
  });
  return release?.requiresAcceptance
    ? { ...release, version: `release:${release.revision}` }
    : null;
}

export async function dpaNoticePolicies(tx: LegalStore = db) {
  const today = todayForPolicies();
  const releases = await tx.legalRelease.findMany({
    where: {
      documentKey: "dpa",
      requiresAcceptance: true,
      effectiveDate: { gt: today },
    },
    orderBy: { effectiveDate: "asc" },
    select: { revision: true, title: true, effectiveDate: true },
  });
  const current = await effectiveDpaPolicy(tx);
  return [
    ...(current ? [current] : []),
    ...releases.map((release) => ({
      ...release,
      requiresAcceptance: true,
      version: `release:${release.revision}`,
    })),
  ];
}
