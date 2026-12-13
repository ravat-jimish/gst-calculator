"use server";

import { loadImage } from "@napi-rs/canvas";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { invoicePreferenceGroups, parseInvoicePreferences, readInvoicePreferences, validInvoiceNumbering,
  type InvoicePreferenceGroup } from "./invoice-preferences";

export async function saveInvoicePreferences(businessId: string, group: InvoicePreferenceGroup, input: unknown, resetNumbering = false) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return "Sign in again to save invoice settings.";
  const values = parseInvoicePreferences(input);
  if (!values || typeof businessId !== "string" || !Object.hasOwn(invoicePreferenceGroups, group)) return "Check the invoice settings and try again.";

  try {
    if (group === "signature" && values.signatureImage) {
      const png = Buffer.from(values.signatureImage.slice("data:image/png;base64,".length), "base64");
      if (png.length < 24 || png.toString("ascii", 12, 16) !== "IHDR"
        || png.readUInt32BE(16) > 480 || png.readUInt32BE(20) > 160) {
        return "Choose a valid signature image.";
      }
      try {
        await loadImage(png);
      } catch {
        return "Choose a valid signature image.";
      }
    }
    return await db.$transaction(async (tx) => {
      const where = { id: businessId, ownerId: session.user.id };
      const business = await tx.business.findUnique({ where, select: { invoicePreferences: true } });
      if (!business) return "Business unavailable.";
      const current = readInvoicePreferences(business.invoicePreferences);
      const patch = Object.fromEntries(invoicePreferenceGroups[group].map((key) => [key, values[key]]));
      const updated = parseInvoicePreferences({ ...current, ...patch });
      if (!updated) return "Check the invoice settings and try again.";
      if (group === "salesNumbering" || group === "purchaseNumbering") {
        const prior = current[group];
        const numbering = updated[group];
        numbering.nextNumber = resetNumbering === true || prior.nextNumber === prior.startsAt
          ? numbering.startsAt : prior.nextNumber;
        if (!validInvoiceNumbering(numbering, group === "salesNumbering" ? "SALE" : "PURCHASE")) {
          return "Use letters, numbers, slashes, or hyphens and keep the complete invoice number within 16 characters.";
        }
      }
      await tx.business.update({ where, data: { invoicePreferences: updated } });
      return updated;
    }, { isolationLevel: "Serializable" });
  } catch {
    return "Could not save invoice settings. Refresh the page and try again.";
  }
}
