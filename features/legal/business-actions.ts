"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { getCustomerSession } from "@/lib/customer-session";

export async function loadBusinessRepresentatives(businessId: string) {
  const session = await getCustomerSession({ headers: await headers() });
  if (!session || typeof businessId !== "string" || !businessId) return null;
  const business = await db.business.findFirst({
    where: {
      id: businessId,
      ownerId: session.user.id,
      suspendedAt: null,
      owner: { deletionScheduledAt: null },
    },
    select: {
      owner: { select: { emailVerified: true } },
      representatives: {
        orderBy: { designatedAt: "asc" },
        select: {
          userId: true,
          designatedAt: true,
          user: { select: { name: true, email: true, emailVerified: true } },
        },
      },
    },
  });
  return business
    ? {
        ownerEmailVerified: business.owner.emailVerified,
        representatives: business.representatives,
      }
    : null;
}

export async function updateBusinessRepresentative(
  businessId: string,
  userId: string,
  operation: "add" | "remove",
  email?: string,
) {
  const session = await getCustomerSession({ headers: await headers() });
  if (!session) return "Sign in again.";
  if (
    typeof businessId !== "string" ||
    !businessId ||
    !["add", "remove"].includes(operation)
  )
    return "Invalid representative request.";
  try {
    const message = await db.$transaction(
      async (tx) => {
        const business = await tx.business.findFirst({
          where: {
            id: businessId,
            ownerId: session.user.id,
            suspendedAt: null,
            owner: { suspendedAt: null, deletionScheduledAt: null },
          },
          select: { owner: { select: { emailVerified: true } } },
        });
        if (!business)
          return "Only the business owner can manage representatives.";
        if (!business.owner.emailVerified)
          return "Verify the owner’s email before designating representatives.";
        if (operation === "add") {
          const normalized = String(email ?? "")
            .trim()
            .toLowerCase();
          if (
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized) ||
            normalized.length > 254
          )
            return "Enter a valid verified email address.";
          const representative = await tx.user.findFirst({
            where: { email: { equals: normalized, mode: "insensitive" } },
            select: { id: true, email: true, emailVerified: true },
          });
          if (
            !representative ||
            !representative.emailVerified ||
            representative.id === session.user.id
          )
            return "Choose an existing account with a verified email, other than the owner.";
          await tx.businessRepresentative.create({
            data: {
              businessId,
              userId: representative.id,
              designatedById: session.user.id,
            },
          });
          await tx.businessTeamAudit.create({
            data: {
              businessId,
              actorId: session.user.id,
              action: "Legal representative designated",
              detail: representative.email,
            },
          });
          return null;
        }
        if (!userId || userId === session.user.id)
          return "Choose a designated representative.";
        const removed = await tx.businessRepresentative.deleteMany({
          where: { businessId, userId },
        });
        if (!removed.count) return "Representative unavailable.";
        const representative = await tx.user.findUnique({
          where: { id: userId },
          select: { email: true },
        });
        await tx.businessTeamAudit.create({
          data: {
            businessId,
            actorId: session.user.id,
            action: "Legal representative removed",
            detail: representative?.email ?? userId,
          },
        });
        return null;
      },
      { isolationLevel: "Serializable" },
    );
    if (!message) revalidatePath("/", "layout");
    return message;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002")
        return "That representative is already designated.";
      if (error.code === "P2034")
        return "The representative list changed. Refresh and try again.";
    }
    throw error;
  }
}
