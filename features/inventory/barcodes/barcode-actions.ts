"use server";

import { masterScope } from "@/features/business-team/master-scope";
import { Prisma } from "@/generated/prisma/client";
import {
  barcodeEncoding,
  barcodeFormats,
  type BarcodeFormat,
} from "./barcode-encoding";
import { db } from "@/lib/db";
import {
  cachedItemSelect,
  visibleCatalogItem,
} from "@/features/inventory/items/item-data";

export async function saveItemBarcode(
  itemId: string,
  code: string,
  format: BarcodeFormat,
  businessId?: string,
) {
  if (
    typeof itemId !== "string" ||
    typeof code !== "string" ||
    !barcodeFormats.includes(format)
  )
    return "Invalid barcode.";
  const barcode = code.trim();
  if (!barcodeEncoding(barcode, format))
    return "Enter a valid barcode for the selected format.";
  try {
    return await db.$transaction(
      async (tx) => {
        const scope = await masterScope(tx, businessId, "barcode.save");
        if (!scope) return "You cannot save barcodes for this business.";
        return visibleCatalogItem(
          await tx.catalogItem.update({
            where: { id: itemId, ...scope.where },
            data: { barcode, barcodeFormat: format },
            select: cachedItemSelect,
          }),
          scope.access,
        );
      },
      { isolationLevel: "Serializable" },
    );
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    )
      return "This barcode is assigned to another item.";
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2025"
    )
      return "This item is no longer available.";
    throw error;
  }
}
