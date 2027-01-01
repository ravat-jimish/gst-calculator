import { db } from "@/lib/db";
import {
  isPolicyKey,
  policyPaths,
  policyVersionPath,
  todayForPolicies,
  type PolicyKey,
} from "@/lib/legal-releases";

const metadata = {
  documentKey: true,
  revision: true,
  title: true,
  effectiveDate: true,
  publishedAt: true,
  contentHash: true,
} as const;

export async function publishedIndex() {
  const versions = await db.legalRelease.findMany({
    select: metadata,
    orderBy: [{ documentKey: "asc" }, { effectiveDate: "desc" }],
  });
  const today = todayForPolicies();
  const current = new Set<string>();
  return versions.flatMap((version) => {
    const key = version.documentKey;
    if (!isPolicyKey(key)) return [];
    const upcoming = version.effectiveDate > today;
    const effective = !upcoming && !current.has(key);
    if (effective) current.add(key);
    return [
      {
        ...version,
        key,
        upcoming,
        effective,
        id: key + "-v" + version.revision,
        path: policyPaths[key],
        permanentPath: policyVersionPath(key, version.revision),
      },
    ];
  });
}

export async function publishedPolicy(key: PolicyKey, revision?: number) {
  return db.legalRelease.findFirst({
    where: {
      documentKey: key,
      ...(revision === undefined
        ? { effectiveDate: { lte: todayForPolicies() } }
        : { revision }),
    },
    orderBy: { effectiveDate: "desc" },
    select: { ...metadata, content: true },
  });
}
