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
  if (id !== null && (typeof id !== "string" || !id)) return "Invalid contact.";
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
  try {
    return await db.$transaction(
      async (tx) => {
        const directory = kind === "CUSTOMER" ? "customers" : "suppliers";
        const scope = await masterScope(
          tx,
          businessId,
          directory + (id === null ? ".create" : ".edit"),
        );
        if (!scope) return "You cannot save contacts for this business.";
        if (id !== null) {
          return tx.tradingParty.update({
            where: { id, kind, ...scope.where },
            data,
            select: cachedPartySelect,
          });
        }
        const { userId, teamBusinessId } = scope;
        const limit = scope.access.limits[directory];
        if (
          limit != null &&
          (await tx.tradingParty.count({
            where: {
              userId,
              kind,
              OR: [{ teamBusinessId }, { teamBusinessId: null }],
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
  if (typeof id !== "string" || !id) return "Contact no longer available.";
  return db.$transaction(
    async (tx) => {
      const scope = await masterScope(
        tx,
        businessId,
        (kind === "CUSTOMER" ? "customers." : "suppliers.") + "delete",
      );
      if (!scope) return "You cannot delete contacts for this business.";
      const { count } = await tx.tradingParty.deleteMany({
        where: { id, kind, ...scope.where },
      });
      return count ? null : "Contact no longer available.";
    },
    { isolationLevel: "Serializable" },
  );
}
