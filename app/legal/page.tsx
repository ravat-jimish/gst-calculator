import Link from "next/link";
import { LegalPage } from "@/app/legal-page";
import { publishedIndex } from "@/features/legal/publications";
import { privacyPath, termsPath, legalRevision } from "@/lib/legal";
import { policyDate } from "@/lib/legal-releases";
import { publicMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";
export const metadata = publicMetadata(
  "/legal",
  "Legal & Privacy",
  "Published LekhaVahi policies and effective dates.",
);

export default async function PolicyDirectory() {
  const versions = await publishedIndex();
  const current = versions.filter((v) => v.effective);
  const upcoming = versions.filter((v) => v.upcoming);
  const earlier = versions.filter((v) => !v.upcoming && !v.effective);
  const legacy = [
    { key: "terms", title: "Terms and Conditions", path: termsPath },
    { key: "privacy", title: "Privacy Policy", path: privacyPath },
  ].filter((v) => !current.some((active) => active.key === v.key));
  return (
    <LegalPage title="Legal & Privacy" currentPath="/legal">
      <section>
        <h2>Current policies</h2>
        <ul className="policy-list">
          {legacy.map((v) => (
            <li key={v.key}>
              <Link href={v.path}>{v.title}</Link>
              <time dateTime={legalRevision}>2 December 2026</time>
            </li>
          ))}
          {current.map((v) => (
            <li key={v.id}>
              <Link href={v.path}>{v.title}</Link>
              <time>{policyDate(v.effectiveDate)}</time>
            </li>
          ))}
        </ul>
      </section>
      {upcoming.length > 0 && (
        <section>
          <h2>Upcoming policies</h2>
          <ul className="policy-list">
            {upcoming.map((v) => (
              <li key={v.id}>
                <Link href={v.permanentPath}>
                  {v.title} · v{v.revision}
                </Link>
                <time>Effective {policyDate(v.effectiveDate)}</time>
              </li>
            ))}
          </ul>
        </section>
      )}
      {earlier.length > 0 && (
        <section>
          <h2>Previous versions</h2>
          <ul className="policy-list">
            {earlier.map((v) => (
              <li key={v.id}>
                <Link href={v.permanentPath}>
                  {v.title} · v{v.revision}
                </Link>
                <time>{policyDate(v.effectiveDate)}</time>
              </li>
            ))}
          </ul>
        </section>
      )}
    </LegalPage>
  );
}
