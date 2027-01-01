import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { LegalPage } from "@/app/legal-page";
import { publishedPolicy } from "@/features/legal/publications";
import { privacyPath, termsPath } from "@/lib/legal";
import {
  isPolicyKey,
  policyDate,
  policyPaths,
  policyVersionPath,
  todayForPolicies,
} from "@/lib/legal-releases";

export async function Policy({
  slug,
  version,
}: {
  slug: string;
  version?: string;
}) {
  if (
    !isPolicyKey(slug) ||
    (version !== undefined && !/^[1-9]\d{0,8}$/.test(version))
  )
    notFound();
  const policy = await publishedPolicy(
    slug,
    version ? Number(version) : undefined,
  );
  if (!policy) {
    if (!version && slug === "terms") redirect(termsPath);
    if (!version && slug === "privacy") redirect(privacyPath);
    notFound();
  }
  const upcoming = policy.effectiveDate > todayForPolicies();
  const permanence = policyVersionPath(slug, policy.revision);
  return (
    <LegalPage
      title={policy.title}
      currentPath={policyPaths[slug]}
      effectiveDate={
        <>
          Version {policy.revision} · {upcoming ? "Upcoming" : "Effective"}{" "}
          {policyDate(policy.effectiveDate)}
        </>
      }
    >
      <p>
        {version ? (
          <Link href={policyPaths[slug]}>View current policy</Link>
        ) : (
          <Link href={permanence}>
            Permanent link to version {policy.revision}
          </Link>
        )}
      </p>
      {slug === "dpa" && (
        <p>
          Standard agreement for businesses. Individual acceptance records are
          private.
        </p>
      )}
      {policy.content.split(/\n\s*\n/).map((paragraph, i) =>
        paragraph.startsWith("## ") ? (
          <h2 key={i}>{paragraph.slice(3)}</h2>
        ) : (
          <p className="policy-body" key={i}>
            {paragraph}
          </p>
        ),
      )}
    </LegalPage>
  );
}
