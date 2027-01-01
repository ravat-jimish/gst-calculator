import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { isInvitationExpired } from "./invitation-policy";

type Invitee = { id: string; email: string; emailVerified: boolean };
export async function invitationsFor(user: Invitee) {
  if (!user.emailVerified) return [];
  return db.businessMember.findMany({
    where: {
      status: "INVITED",
      expiresAt: { gt: new Date() },
      email: user.email.toLowerCase(),
      business: {
        suspendedAt: null,
        owner: { suspendedAt: null, deletionScheduledAt: null },
      },
    },
    select: {
      id: true,
      expiresAt: true,
      business: { select: { name: true, gstin: true } },
      role: { select: { name: true } },
    },
  });
}

export async function applyInvitation(
  tx: Prisma.TransactionClient,
  user: Invitee,
  id: string,
  accept: boolean,
) {
  if (!user.emailVerified)
    return "Verify your email before accepting an invitation.";
  const row = await tx.businessMember.findFirst({
    where: {
      id,
      status: "INVITED",
      email: user.email.toLowerCase(),
      business: {
        suspendedAt: null,
        owner: { suspendedAt: null, deletionScheduledAt: null },
      },
    },
    include: { business: { include: { entitlement: true } } },
  });
  if (!row || row.business.ownerId === user.id)
    return "Invitation unavailable.";
  if (isInvitationExpired(row.expiresAt)) {
    await tx.businessMember.update({
      where: { id },
      data: { status: "EXPIRED" },
    });
    return "This invitation has expired. Ask the business owner to send a new one.";
  }
  if (accept) {
    const limits = row.business.entitlement?.limits as
      Record<string, number | null> | undefined;
    const limit = limits?.employees;
    const seats =
      1 +
      (await tx.businessMember.count({
        where: {
          businessId: row.businessId,
          OR: [
            { status: "ACTIVE" },
            { status: "INVITED", expiresAt: { gt: new Date() } },
          ],
        },
      }));
    if (limit != null && seats > limit)
      return "The business has reached its member limit.";
    await tx.businessMember.update({
      where: { id },
      data: { status: "ACTIVE", userId: user.id },
    });
  } else await tx.businessMember.delete({ where: { id } });
  await tx.businessTeamAudit.create({
    data: {
      businessId: row.businessId,
      actorId: user.id,
      action: accept ? "Invitation accepted" : "Invitation declined",
      detail: row.email,
    },
  });
  return null;
}
