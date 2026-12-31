"use server";

import { headers } from "next/headers";
import { getCustomerIdentity } from "@/lib/customer-session";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { registerBusiness } from "@/features/settings/register-business";
import { applyInvitation } from "@/features/business-team/invitations";
import { invoiceDefaults } from "@/features/invoices/domain/invoice";
import {
  parseDraft,
  registration,
  steps,
  validateStep,
  type Step,
} from "./setup";

export async function saveOnboarding(
  revision: number,
  input: unknown,
  action: "save" | "next" | "back" | "skip" | "finish" | "join",
  invitationId?: string,
): Promise<
  | { error: string }
  | { step: Step | "complete"; revision: number; skipped: boolean }
> {
  const session = await getCustomerIdentity({ headers: await headers() });
  if (!session) return { error: "Sign in again to continue your setup." };
  const draft = parseDraft(input);
  if (!draft || !Number.isSafeInteger(revision))
    return { error: "Check the details and try again." };
  const id = session.user.id;
  try {
    return await db.$transaction(
      async (tx) => {
        const user = await tx.user.findUnique({
          where: { id, suspendedAt: null },
          select: {
            onboardingStep: true,
            onboardingRevision: true,
            email: true,
            emailVerified: true,
          },
        });
        if (!user) return { error: "This account is unavailable." };
        if (user.onboardingStep === "complete")
          return {
            step: "complete",
            revision: user.onboardingRevision,
            skipped: false,
          };
        if (revision !== user.onboardingRevision)
          return {
            error:
              "Setup changed in another tab. Refresh to continue from the saved step.",
          };
        const step = user.onboardingStep as Step;
        const index = steps.indexOf(step);
        let next: Step | "complete" = step;
        if (action === "back" && index > 0) next = steps[index - 1];
        else if (action === "next" && index < steps.length - 1) {
          const error = validateStep(step, draft);
          if (error) return { error };
          if (step === "settings") draft.skipped = false;
          next = steps[index + 1];
        } else if (action === "skip" && step === "settings") {
          draft.skipped = true;
          next = "review";
        } else if (action === "finish" && step === "review") {
          const error = validateStep(step, draft);
          if (error) return { error };
          const preferences = draft.skipped
            ? undefined
            : {
                ...invoiceDefaults,
                template: draft.template,
                gstReportingPeriod: draft.period,
              };
          const business = await registerBusiness(
            tx,
            id,
            registration(draft),
            preferences,
          );
          if (!business)
            return {
              error:
                "Your plan does not allow this setup. Check your settings or contact support.",
            };
          next = "complete";
        } else if (
          action === "join" &&
          step === "business" &&
          typeof invitationId === "string"
        ) {
          const error = validateStep("profile", draft);
          if (error) return { error };
          const issue = await applyInvitation(
            tx,
            { ...user, id },
            invitationId,
            true,
          );
          if (issue) return { error: issue };
          next = "complete";
        } else if (action !== "save")
          return { error: "Complete the current step first." };

        await tx.user.update({
          where: { id, onboardingRevision: revision },
          data: {
            onboardingStep: next,
            onboardingRevision: { increment: 1 },
            onboardingDraft: next === "complete" ? Prisma.DbNull : draft,
            ...(next === "complete" && {
              name: draft.name.trim(),
              jobTitle: draft.jobTitle.trim() || null,
            }),
          },
        });
        return { step: next, revision: revision + 1, skipped: draft.skipped };
      },
      { isolationLevel: "Serializable" },
    );
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    )
      return { error: "That GSTIN is already registered on your account." };
    return {
      error: "Could not save your setup. Refresh to check the last saved step.",
    };
  }
}
