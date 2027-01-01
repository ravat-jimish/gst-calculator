"use server";

import { headers } from "next/headers";
import { getCustomerIdentity } from "@/lib/customer-session";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { parseDraft } from "@/features/onboarding/setup";
import { applyInvitation } from "./invitations";

export async function joinBusiness(id: string) {
  const session = await getCustomerIdentity({ headers: await headers() });
  if (!session) return { error: "Sign in to join this business." };
  if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,100}$/.test(id))
    return { error: "This invitation is unavailable." };
  const userId = session.user.id;
  try {
    return await db.$transaction(
      async (tx) => {
        const user = await tx.user.findUnique({
          where: { id: userId, suspendedAt: null, deletionScheduledAt: null },
          select: {
            id: true,
            email: true,
            emailVerified: true,
            name: true,
            onboardingStep: true,
            onboardingDraft: true,
          },
        });
        if (!user?.emailVerified)
          return {
            error:
              "Sign in with the verified email address that received this invitation.",
          };
        const member = await tx.businessMember.findFirst({
          where: {
            id,
            email: user.email.toLowerCase(),
            business: {
              suspendedAt: null,
              owner: { suspendedAt: null, deletionScheduledAt: null },
            },
          },
          select: { businessId: true, status: true, userId: true },
        });
        if (
          !member ||
          (member.status !== "INVITED" &&
            !(member.status === "ACTIVE" && member.userId === userId))
        )
          return {
            error:
              "This invitation is unavailable for this account. Check the invited email or ask the owner for a new invitation.",
          };
        const draft = parseDraft(user.onboardingDraft);
        const name = draft?.name.trim() || user.name.trim();
        if (user.onboardingStep !== "complete" && (!name || name.length > 100))
          return {
            error:
              "Complete your profile in setup before joining the business.",
          };
        if (member.status === "INVITED") {
          const issue = await applyInvitation(tx, user, id, true);
          if (issue) return { error: issue };
        }
        // A verified member joins an existing registration with the role stored on it.
        if (user.onboardingStep !== "complete") {
          await tx.user.update({
            where: { id: userId },
            data: {
              name,
              jobTitle: draft?.jobTitle.trim() || null,
              onboardingStep: "complete",
              onboardingDraft: Prisma.DbNull,
              onboardingRevision: { increment: 1 },
            },
          });
        }
        return { userId, businessId: member.businessId };
      },
      { isolationLevel: "Serializable" },
    );
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    )
      return {
        error: "This account already has a membership in the business.",
      };
    return { error: "Could not join the business. Try again." };
  }
}
