import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCustomerIdentity } from "@/lib/customer-session";
import { db } from "@/lib/db";
import { phoneOnlyEmailSuffix } from "@/lib/phone";
import { invitationsFor } from "@/features/business-team/invitations";
import { defaults, parseDraft, type Step } from "@/features/onboarding/setup";
import { Onboarding } from "@/features/onboarding/onboarding";
import { privateMetadata } from "@/lib/seo";

export const metadata = {
  title: "Set up your account | LekhaVahi",
  robots: privateMetadata,
};

export default async function Page() {
  const session = await getCustomerIdentity({ headers: await headers() });
  if (!session || session.user.onboardingStep === "complete") redirect("/");
  const user = await db.user.findUniqueOrThrow({
    where: { id: session.user.id },
    select: {
      id: true,
      email: true,
      emailVerified: true,
      phoneNumber: true,
      name: true,
      jobTitle: true,
      onboardingStep: true,
      onboardingRevision: true,
      onboardingDraft: true,
    },
  });
  if (user.onboardingStep === "complete") redirect("/");
  const phoneOnly = user.email.endsWith(phoneOnlyEmailSuffix);
  const draft = parseDraft(user.onboardingDraft) ?? {
    ...defaults,
    name: phoneOnly && user.name === "LekhaVahi user" ? "" : user.name,
    jobTitle: user.jobTitle ?? "",
  };
  return (
    <Onboarding
      key={user.id}
      initialStep={user.onboardingStep as Step}
      initialRevision={user.onboardingRevision}
      initialDraft={draft}
      contact={phoneOnly ? user.phoneNumber : user.email}
      invitations={await invitationsFor(user)}
    />
  );
}
