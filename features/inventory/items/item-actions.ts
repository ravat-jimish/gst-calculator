"use server";

import { masterScope } from "@/features/business-team/master-scope";
import { permits } from "@/features/business-team/permissions";
import { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { decimalToHundredths } from "@/lib/gst";
import { invoiceUnits } from "@/features/invoices/domain/invoice";
import {
  cachedItemSelect,
  visibleCatalogItem,
  type CatalogItem,
} from "./item-data";

export async function saveItem(
  id: string | null,
  form: FormData,
  businessId?: string,
): Promise<CatalogItem | string> {
  const scope = await masterScope(
    businessId,
    "inventory.items." + (id ? "edit" : "create"),
  );
  if (!scope) return "You cannot save items for this business.";
  const { userId, teamBusinessId, owner, access } = scope;

  const name = String(form.get("name") ?? "").trim();
  const description = String(form.get("description") ?? "").trim();
  const hsnSac = String(form.get("hsnSac") ?? "").trim();
  const unit = String(form.get("unit") ?? "");
  const basePricePaise = decimalToHundredths(
    String(form.get("basePrice") ?? ""),
  );
  const gstRate = decimalToHundredths(String(form.get("gstRate") ?? ""));
  const sku =
    String(form.get("sku") ?? "")
      .trim()
      .toUpperCase() || null;
  const purchase = String(form.get("purchasePrice") ?? "").trim();
  const selling = String(form.get("sellingPrice") ?? "").trim();
  const target = String(form.get("targetMargin") ?? "").trim();
  const purchasePricePaise = decimalToHundredths(purchase);
  const sellingPricePaise = decimalToHundredths(selling);
  const targetMargin = decimalToHundredths(target);

  if (!name || name.length > 120)
    return "Enter an item name with up to 120 characters.";
  if (description.length > 500)
    return "Keep the description to 500 characters or fewer.";
  if (hsnSac && !/^\d{4,8}$/.test(hsnSac))
    return "Enter an HSN or SAC code with 4 to 8 digits.";
  if (!invoiceUnits.some(([code]) => code === unit)) return "Choose a unit.";
  if (basePricePaise === null)
    return "Enter a base price with up to two decimal places.";
  if (gstRate === null || gstRate > 10000n)
    return "Enter a GST rate between 0% and 100%.";

  if (sku && sku.length > 60) return "Keep the SKU to 60 characters or fewer.";
  if (
    (purchase && purchasePricePaise === null) ||
    (selling && sellingPricePaise === null)
  )
    return "Enter valid default prices.";
  if (target && (targetMargin === null || targetMargin > 10000n))
    return "Enter a target margin from 0% to 100%.";
  const data = {
    name,
    description,
    hsnSac,
    unit,
    basePricePaise,
    gstRateBps: Number(gstRate),
    sku,
    purchasePricePaise,
    sellingPricePaise,
    targetMarginBps: targetMargin === null ? null : Number(targetMargin),
    trackInventory: form.get("trackInventory") === "on",
  };

  try {
    if (id === null)
      return await db.$transaction(
        async (tx) => {
          if (
            access &&
            ((purchasePricePaise !== null &&
              !permits(access, "inventory.purchase_price.edit")) ||
              (sellingPricePaise !== null &&
                !permits(access, "inventory.selling_price.edit")) ||
              (targetMargin !== null &&
                !permits(access, "inventory.margin.edit")))
          )
            return "Your role cannot configure these prices or margins.";
          const limit = access?.limits.inventory_items;
          if (
            limit != null &&
            (await tx.catalogItem.count({
              where: {
                userId,
                OR: [{ teamBusinessId: businessId }, { teamBusinessId: null }],
              },
            })) >= limit
          )
            return "Your plan item limit has been reached.";
          return visibleCatalogItem(
            await tx.catalogItem.create({
              data: { ...data, userId, teamBusinessId },
              select: cachedItemSelect,
            }),
            access,
          );
        },
        { isolationLevel: "Serializable" },
      );
    return await db.$transaction(
      async (tx) => {
        const item = await tx.catalogItem.findUnique({
          where: { id, userId, ...(!owner ? { teamBusinessId } : {}) },
          select: {
            unit: true,
            purchasePricePaise: true,
            sellingPricePaise: true,
            targetMarginBps: true,
            _count: { select: { stockMovements: true } },
          },
        });
        if (!item) return "This item is no longer available.";
        if (item.unit !== unit && item._count.stockMovements)
          return "The unit cannot change after stock movements have been recorded.";
        if (access) {
          if (!permits(access, "inventory.purchase_price.edit"))
            data.purchasePricePaise = item.purchasePricePaise;
          if (!permits(access, "inventory.selling_price.edit"))
            data.sellingPricePaise = item.sellingPricePaise;
          if (!permits(access, "inventory.margin.edit"))
            data.targetMarginBps = item.targetMarginBps;
        }
        return visibleCatalogItem(
          await tx.catalogItem.update({
            where: { id, userId, ...(!owner ? { teamBusinessId } : {}) },
            data,
            select: cachedItemSelect,
          }),
          access,
        );
      },
      { isolationLevel: "Serializable" },
    );
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    )
      return "This SKU is already in use.";
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2025"
    )
      return "This item is no longer available.";
    throw error;
  }
}

export async function deleteItem(
  id: string,
  businessId?: string,
): Promise<string | null> {
  const scope = await masterScope(businessId, "inventory.items.delete");
  if (!scope) return "You cannot delete items for this business.";
  const { userId, teamBusinessId, owner } = scope;
  if (typeof id !== "string" || !id) return "This item is no longer available.";
  const { count } = await db.catalogItem.deleteMany({
    where: {
      id,
      userId,
      ...(!owner ? { teamBusinessId } : {}),
      stockMovements: { none: {} },
    },
  });
  if (
    !count &&
    (await db.catalogItem.findUnique({
      where: { id, userId, ...(!owner ? { teamBusinessId } : {}) },
      select: { id: true },
    }))
  )
    return "Items with stock history cannot be deleted.";
  return count ? null : "This item is no longer available.";
}
