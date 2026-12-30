"use server";

import { masterScope } from "@/features/business-team/master-scope";
import { headers } from "next/headers";
import { Prisma } from "@/generated/prisma/client";
import { getCustomerSession } from "@/lib/customer-session";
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
  const session = await getCustomerSession({ headers: await headers() });
  if (!session) return "Sign in again to save a barcode.";
  if (
    typeof itemId !== "string" ||
    typeof code !== "string" ||
    !barcodeFormats.includes(format)
  )
    return "Invalid barcode.";
  const scope = await masterScope(businessId, "barcode.save");
  if (!scope) return "You cannot save barcodes for this business.";
  const barcode = code.trim();
  if (!barcodeEncoding(barcode, format))
    return "Enter a valid barcode for the selected format.";
  try {
    return visibleCatalogItem(
      await db.catalogItem.update({
        where: {
          id: itemId,
          userId: scope.userId,
          ...(!scope.owner ? { teamBusinessId: businessId } : {}),
        },
        data: { barcode, barcodeFormat: format },
        select: cachedItemSelect,
      }),
      scope.access,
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
