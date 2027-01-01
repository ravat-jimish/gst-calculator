import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { AuthFrame } from "@/app/auth-frame";
import { LoginForm } from "@/app/forms";
import { JoinBusiness } from "@/features/business-team/join-business";
import { getCustomerIdentity } from "@/lib/customer-session";
import { privateMetadata } from "@/lib/seo";
import { activeConsentPolicies } from "@/features/legal/consent";

export const metadata = {
  title: "Join business | LekhaVahi",
  robots: privateMetadata,
  referrer: "no-referrer",
};

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ verified?: string; error?: string }>;
}) {
  const { id } = await params;
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id)) notFound();
  const query = await searchParams;
  const session = await getCustomerIdentity({ headers: await headers() });
  if (session)
    return (
      <AuthFrame>
        <JoinBusiness key={id} id={id} />
      </AuthFrame>
    );
  const consentPolicies = await activeConsentPolicies();
  return (
    <AuthFrame>
      <LoginForm
        invitation
        startWithEmail
        startWithReset={false}
        phoneSandbox={false}
        signedInPath={"/join/" + id}
        verification={
          query.error ? "error" : query.verified === "1" ? "success" : undefined
        }
        consentPolicies={{
          versions: {
            terms: consentPolicies.terms.version,
            privacy: consentPolicies.privacy.version,
          },
          termsHref: consentPolicies.terms.href,
          privacyHref: consentPolicies.privacy.href,
        }}
      />
    </AuthFrame>
  );
}
