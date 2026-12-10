import type { Prisma } from "@/generated/prisma/client";

export const cachedItemSelect = { id: true, name: true, description: true, hsnSac: true, unit: true, basePricePaise: true, gstRateBps: true,
  sku: true, barcode: true, barcodeFormat: true, trackInventory: true, purchasePricePaise: true, sellingPricePaise: true, targetMarginBps: true } as const;

export type CatalogItem = Prisma.CatalogItemGetPayload<{ select: typeof cachedItemSelect }>;
