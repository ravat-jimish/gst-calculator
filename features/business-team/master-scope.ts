import { getCustomerSession } from "@/lib/customer-session";
import { headers } from "next/headers";
import { accessFor, permits } from "./access";
import type { Prisma } from "@/generated/prisma/client";

export async function masterScope(
  tx: Prisma.TransactionClient,
  businessId: string | undefined,
  permission: string,
) {
  if (typeof businessId !== "string" || !businessId) return null;
  const session = await getCustomerSession({ headers: await headers() });
  if (!session) return null;
  const context = await accessFor(businessId, session.user.id, tx);
  if (!context || !permits(context.access, permission)) return null;
  const userId = context.business.ownerId;
  // Legacy records without a business ID are shared across the owner's registrations.
  const shared =
    context.access.owner &&
    !(await tx.business.findFirst({
      where: {
        ownerId: userId,
        id: { not: businessId },
        OR: [
          { suspendedAt: { not: null } },
          {
            entitlement: {
              is: { NOT: { permissionKeys: { has: permission } } },
            },
          },
        ],
      },
      select: { id: true },
    }));
  return {
    userId,
    teamBusinessId: businessId,
    access: context.access,
    where: {
      userId,
      OR: shared
        ? [{ teamBusinessId: businessId }, { teamBusinessId: null }]
        : [{ teamBusinessId: businessId }],
    },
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
