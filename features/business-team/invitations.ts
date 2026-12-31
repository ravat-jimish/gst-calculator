import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";

type Invitee = { id: string; email: string; emailVerified: boolean };
export async function invitationsFor(user: Invitee) {
  if (!user.emailVerified) return [];
  return db.businessMember.findMany({
    where: {
      status: "INVITED",
      email: user.email.toLowerCase(),
      business: { suspendedAt: null, owner: { suspendedAt: null } },
    },
    select: {
      id: true,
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
      business: { suspendedAt: null, owner: { suspendedAt: null } },
    },
    include: { business: { include: { entitlement: true } } },
  });
  if (!row || row.business.ownerId === user.id)
    return "Invitation unavailable.";
  if (accept) {
    const limits = row.business.entitlement?.limits as
      Record<string, number | null> | undefined;
    const limit = limits?.employees;
    const seats =
      1 +
      (await tx.businessMember.count({
        where: {
          businessId: row.businessId,
          status: { in: ["INVITED", "ACTIVE"] },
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
