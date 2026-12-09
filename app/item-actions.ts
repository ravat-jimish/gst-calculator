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
  const sku = String(form.get("sku") ?? "").trim().toUpperCase() || null;
  const purchase = String(form.get("purchasePrice") ?? "").trim();
  const selling = String(form.get("sellingPrice") ?? "").trim();
  const target = String(form.get("targetMargin") ?? "").trim();
  const purchasePricePaise = decimalToHundredths(purchase);
  const sellingPricePaise = decimalToHundredths(selling);
  const targetMargin = decimalToHundredths(target);

  if (!name || name.length > 120) return "Enter an item name with up to 120 characters.";
  if (description.length > 500) return "Keep the description to 500 characters or fewer.";
  if (hsnSac && !/^\d{4,8}$/.test(hsnSac)) return "Enter an HSN or SAC code with 4 to 8 digits.";
  if (!invoiceUnits.some(([code]) => code === unit)) return "Choose a unit.";
  if (basePricePaise === null) return "Enter a base price with up to two decimal places.";
  if (gstRate === null || gstRate > 10000n) return "Enter a GST rate between 0% and 100%.";

  if (sku && sku.length > 60) return "Keep the SKU to 60 characters or fewer.";
  if ((purchase && purchasePricePaise === null) || (selling && sellingPricePaise === null)) return "Enter valid default prices.";
  if (target && (targetMargin === null || targetMargin > 10000n)) return "Enter a target margin from 0% to 100%.";
  const data = { name, description, hsnSac, unit, basePricePaise, gstRateBps: Number(gstRate), sku,
    purchasePricePaise, sellingPricePaise, targetMarginBps: targetMargin === null ? null : Number(targetMargin),
    trackInventory: form.get("trackInventory") === "on" };

  try {
    if (id === null) return await db.catalogItem.create({ data: { ...data, userId }, select: cachedItemSelect });
    return await db.$transaction(async (tx) => {
      const item = await tx.catalogItem.findUnique({ where: { id, userId }, select: { unit: true, _count: { select: { stockMovements: true } } } });
      if (!item) return "This item is no longer available.";
      if (item.unit !== unit && item._count.stockMovements) return "The unit cannot change after stock movements have been recorded.";
      return tx.catalogItem.update({ where: { id, userId }, data, select: cachedItemSelect });
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return "This SKU is already in use.";
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") return "This item is no longer available.";
    throw error;
  }
}

export async function deleteItem(id: string): Promise<string | null> {
  const userId = await currentUserId();
  if (!userId) return "Sign in again to delete the item.";
  if (typeof id !== "string" || !id) return "This item is no longer available.";
  const { count } = await db.catalogItem.deleteMany({ where: { id, userId, stockMovements: { none: {} } } });
  if (!count && await db.catalogItem.findUnique({ where: { id, userId }, select: { id: true } })) return "Items with stock history cannot be deleted.";
  return count ? null : "This item is no longer available.";
}
