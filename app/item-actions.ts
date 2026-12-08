"use server";

import { headers } from "next/headers";
import { Prisma } from "../generated/prisma/client";
import { auth } from "../lib/auth";
import { db } from "../lib/db";
import { decimalToHundredths } from "../lib/gst";
import { invoiceUnits } from "../lib/invoice-builder";
import { cachedItemSelect } from "../lib/ledger-data";

export type CatalogItem = Prisma.CatalogItemGetPayload<{ select: typeof cachedItemSelect }>;

async function currentUserId() {
  const session = await auth.api.getSession({ headers: await headers() });
  return session?.user.id;
}

export async function saveItem(id: string | null, form: FormData): Promise<CatalogItem | string> {
  const userId = await currentUserId();
  if (!userId) return "Sign in again to save the item.";

  const name = String(form.get("name") ?? "").trim();
  const description = String(form.get("description") ?? "").trim();
  const hsnSac = String(form.get("hsnSac") ?? "").trim();
  const unit = String(form.get("unit") ?? "");
  const basePricePaise = decimalToHundredths(String(form.get("basePrice") ?? ""));
  const gstRate = decimalToHundredths(String(form.get("gstRate") ?? ""));

  if (!name || name.length > 120) return "Enter an item name with up to 120 characters.";
  if (description.length > 500) return "Keep the description to 500 characters or fewer.";
  if (hsnSac && !/^\d{4,8}$/.test(hsnSac)) return "Enter an HSN or SAC code with 4 to 8 digits.";
  if (!invoiceUnits.some(([code]) => code === unit)) return "Choose a unit.";
  if (basePricePaise === null) return "Enter a base price with up to two decimal places.";
  if (gstRate === null || gstRate > 10000n) return "Enter a GST rate between 0% and 100%.";

  const data = { name, description, hsnSac, unit, basePricePaise, gstRateBps: Number(gstRate) };
  if (id === null) return db.catalogItem.create({ data: { ...data, userId }, select: cachedItemSelect });

  try {
    return await db.catalogItem.update({ where: { id, userId }, data, select: cachedItemSelect });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") return "This item is no longer available.";
    throw error;
  }
}

export async function deleteItem(id: string): Promise<string | null> {
  const userId = await currentUserId();
  if (!userId) return "Sign in again to delete the item.";
  if (typeof id !== "string" || !id) return "This item is no longer available.";
  const { count } = await db.catalogItem.deleteMany({ where: { id, userId } });
  return count ? null : "This item is no longer available.";
}
