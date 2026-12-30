import { db } from "@/lib/db";
import { getCustomerSession } from "@/lib/customer-session";
import { headers } from "next/headers";
import { accessFor, permits } from "./access";
import type { Prisma } from "@/generated/prisma/client";

export async function masterScope(
  businessId: string | undefined,
  permission: string,
) {
  const session = await getCustomerSession({ headers: await headers() });
  if (!session) return null;
  if (!businessId) {
    // Legacy account master access is preserved for accounts without an assigned business plan.
    const assigned = await db.business.count({
      where: { ownerId: session.user.id, entitlement: { isNot: null } },
    });
    return assigned
      ? null
      : {
          userId: session.user.id,
          teamBusinessId: undefined,
          owner: true,
          limit: null,
          access: undefined,
        };
  }
  const context = await accessFor(businessId, session.user.id);
  if (!context || !permits(context.access, permission)) return null;
  return {
    userId: context.business.ownerId,
    teamBusinessId: businessId,
    owner: context.access.owner,
    access: context.access,
  };
}

export async function itemInBusiness(
  tx: Prisma.TransactionClient,
  businessId: string,
  itemId: string,
) {
  const direct = await tx.catalogItem.findFirst({
    where: {
      id: itemId,
      OR: [
        { teamBusinessId: businessId },
        { stockMovements: { some: { businessId } } },
        { stockLevels: { some: { businessId } } },
      ],
    },
    select: { id: true },
  });
  if (direct) return true;
  const rows = await tx.$queryRaw<
    { id: string }[]
  >`SELECT "id" FROM "BuiltInvoice" WHERE "businessId" = ${businessId}
    AND "document" @> jsonb_build_object('lines', jsonb_build_array(jsonb_build_object('catalogItemId', ${itemId}::text))) LIMIT 1`;
  return rows.length > 0;
}

export async function partyInBusiness(
  tx: Prisma.TransactionClient,
  businessId: string,
  partyId: string,
) {
  if (
    await tx.tradingParty.findFirst({
      where: { id: partyId, teamBusinessId: businessId },
      select: { id: true },
    })
  )
    return true;
  const rows = await tx.$queryRaw<
    { id: string }[]
  >`SELECT "id" FROM "BuiltInvoice" WHERE "businessId" = ${businessId}
    AND ("document" #>> '{client,customerId}' = ${partyId} OR "document" #>> '{client,supplierId}' = ${partyId}) LIMIT 1`;
  return rows.length > 0;
}
