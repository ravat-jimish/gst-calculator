"use server";

import { headers } from "next/headers";
import { Prisma, type TradingPartyKind } from "@/generated/prisma/client";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import type { InvoiceParty } from "@/features/invoices/domain/invoice";
import { cachedPartySelect } from "@/lib/ledger-data";

export type DirectoryParty = InvoiceParty & { id: string };
export type { TradingPartyKind };

async function currentUserId() {
  const session = await auth.api.getSession({ headers: await headers() });
  return session?.user.id;
}

export async function saveTradingParty(kind: TradingPartyKind, id: string | null, form: FormData): Promise<DirectoryParty | string> {
  if (kind !== "CUSTOMER" && kind !== "SUPPLIER") return "Invalid directory.";
  const userId = await currentUserId();
  if (!userId) return "Sign in again to save this contact.";

  const name = String(form.get("name") ?? "").trim();
  const gstin = String(form.get("gstin") ?? "").trim().toUpperCase();
  const address = String(form.get("address") ?? "").trim();

  if (!name || name.length > 120) return "Enter a name with up to 120 characters.";
  if (gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) return "Enter a valid GSTIN.";
  if (address.length > 500) return "Keep the address to 500 characters or fewer.";

  const data = { name, gstin, address };
  if (id === null) return db.tradingParty.create({ data: { ...data, userId, kind }, select: cachedPartySelect });

  try {
    return await db.tradingParty.update({ where: { id, userId, kind }, data, select: cachedPartySelect });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") return "Contact no longer available.";
    throw error;
  }
}

export async function deleteTradingParty(kind: TradingPartyKind, id: string): Promise<string | null> {
  if (kind !== "CUSTOMER" && kind !== "SUPPLIER") return "Invalid directory.";
  const userId = await currentUserId();
  if (!userId) return "Sign in again to delete this contact.";

  const { count } = await db.tradingParty.deleteMany({ where: { id, userId, kind } });
  return count ? null : "Contact no longer available.";
}
