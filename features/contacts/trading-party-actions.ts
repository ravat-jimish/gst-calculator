"use server";

import { masterScope } from "@/features/business-team/master-scope";
import { Prisma, type TradingPartyKind } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import type { InvoiceParty } from "@/features/invoices/domain/invoice";
import { cachedPartySelect } from "@/lib/ledger-data";

export type DirectoryParty = InvoiceParty & { id: string };
export type { TradingPartyKind };

export async function saveTradingParty(
  kind: TradingPartyKind,
  id: string | null,
  form: FormData,
  businessId?: string,
): Promise<DirectoryParty | string> {
  if (kind !== "CUSTOMER" && kind !== "SUPPLIER") return "Invalid directory.";
  const scope = await masterScope(
    businessId,
    (kind === "CUSTOMER" ? "customers." : "suppliers.") +
      (id ? "edit" : "create"),
  );
  if (!scope) return "You cannot save contacts for this business.";
  const { userId, teamBusinessId, owner } = scope;

  const name = String(form.get("name") ?? "").trim();
  const gstin = String(form.get("gstin") ?? "")
    .trim()
    .toUpperCase();
  const address = String(form.get("address") ?? "").trim();

  if (!name || name.length > 120)
    return "Enter a name with up to 120 characters.";
  if (gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin))
    return "Enter a valid GSTIN.";
  if (address.length > 500)
    return "Keep the address to 500 characters or fewer.";

  const data = { name, gstin, address };
  if (id === null)
    return db.$transaction(
      async (tx) => {
        const limit =
          scope.access?.limits[kind === "CUSTOMER" ? "customers" : "suppliers"];
        if (
          limit != null &&
          (await tx.tradingParty.count({
            where: {
              userId,
              kind,
              OR: [{ teamBusinessId: businessId }, { teamBusinessId: null }],
            },
          })) >= limit
        )
          return "Your plan contact limit has been reached.";
        return tx.tradingParty.create({
          data: { ...data, userId, kind, teamBusinessId },
          select: cachedPartySelect,
        });
      },
      { isolationLevel: "Serializable" },
    );

  try {
    return await db.tradingParty.update({
      where: { id, userId, kind, ...(!owner ? { teamBusinessId } : {}) },
      data,
      select: cachedPartySelect,
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2025"
    )
      return "Contact no longer available.";
    throw error;
  }
}

export async function deleteTradingParty(
  kind: TradingPartyKind,
  id: string,
  businessId?: string,
): Promise<string | null> {
  if (kind !== "CUSTOMER" && kind !== "SUPPLIER") return "Invalid directory.";
  const scope = await masterScope(
    businessId,
    (kind === "CUSTOMER" ? "customers." : "suppliers.") + "delete",
  );
  if (!scope) return "You cannot delete contacts for this business.";
  const { userId, teamBusinessId, owner } = scope;

  const { count } = await db.tradingParty.deleteMany({
    where: { id, userId, kind, ...(!owner ? { teamBusinessId } : {}) },
  });
  return count ? null : "Contact no longer available.";
}
