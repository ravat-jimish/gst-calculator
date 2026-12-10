"use server";

import { headers } from "next/headers";
import { Prisma } from "@/generated/prisma/client";
import { auth } from "@/lib/auth";
import { barcodeEncoding, barcodeFormats, type BarcodeFormat } from "./barcode-encoding";
import { db } from "@/lib/db";
import { cachedItemSelect } from "@/features/inventory/items/item-data";

export async function saveItemBarcode(itemId: string, code: string, format: BarcodeFormat) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return "Sign in again to save a barcode.";
  if (typeof itemId !== "string" || typeof code !== "string" || !barcodeFormats.includes(format)) return "Invalid barcode.";
  const barcode = code.trim();
  if (!barcodeEncoding(barcode, format)) return "Enter a valid barcode for the selected format.";
  try {
    return await db.catalogItem.update({
      where: { id: itemId, userId: session.user.id },
      data: { barcode, barcodeFormat: format },
      select: cachedItemSelect,
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return "This barcode is assigned to another item.";
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") return "This item is no longer available.";
    throw error;
  }
}
