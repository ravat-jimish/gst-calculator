import type { Prisma } from "@/generated/prisma/client";
import {
  permits,
  type BusinessAccess,
} from "@/features/business-team/permissions";

export const cachedItemSelect = {
  id: true,
  name: true,
  description: true,
  hsnSac: true,
  unit: true,
  basePricePaise: true,
  gstRateBps: true,
  sku: true,
  barcode: true,
  barcodeFormat: true,
  trackInventory: true,
  purchasePricePaise: true,
  sellingPricePaise: true,
  targetMarginBps: true,
} as const;

export type CatalogItem = Prisma.CatalogItemGetPayload<{
  select: typeof cachedItemSelect;
}>;

export function visibleCatalogItem(
  item: CatalogItem,
  access?: BusinessAccess,
): CatalogItem {
  if (!access) return item;
  return {
    ...item,
    barcode: permits(access, "barcode.view") ? item.barcode : null,
    barcodeFormat: permits(access, "barcode.view") ? item.barcodeFormat : null,
    purchasePricePaise: permits(access, "inventory.purchase_price.view")
      ? item.purchasePricePaise
      : null,
    sellingPricePaise: permits(access, "inventory.selling_price.view")
      ? item.sellingPricePaise
      : null,
    targetMarginBps: permits(access, "inventory.margin.view")
      ? item.targetMarginBps
      : null,
  };
}
