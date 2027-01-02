"use server";

import { accessFor, permits } from "@/features/business-team/access";
import { loadImage } from "@napi-rs/canvas";
import { headers } from "next/headers";
import { getCustomerSession } from "@/lib/customer-session";
import { db } from "@/lib/db";
import { invoicePaymentAccount } from "../server/payment-footer";
import {
  invoicePreferenceGroups,
  parseInvoicePreferences,
  readInvoicePreferences,
  validInvoiceNumbering,
  type InvoicePreferenceGroup,
} from "./invoice-preferences";

export async function saveInvoicePreferences(
  businessId: string,
  group: InvoicePreferenceGroup,
  input: unknown,
  resetNumbering = false,
) {
  const session = await getCustomerSession({ headers: await headers() });
  if (!session) return "Sign in again to save invoice settings.";
  const values = parseInvoicePreferences(input);
  if (
    !values ||
    typeof businessId !== "string" ||
    !Object.hasOwn(invoicePreferenceGroups, group)
  )
    return "Check the invoice settings and try again.";

  try {
    if (group === "signature" && values.signatureImage) {
      const png = Buffer.from(
        values.signatureImage.slice("data:image/png;base64,".length),
        "base64",
      );
      if (
        png.length < 24 ||
        png.toString("ascii", 12, 16) !== "IHDR" ||
        png.readUInt32BE(16) > 480 ||
        png.readUInt32BE(20) > 160
      ) {
        return "Choose a valid signature image.";
      }
      try {
        await loadImage(png);
      } catch {
        return "Choose a valid signature image.";
      }
    }
    return await db.$transaction(
      async (tx) => {
        const context = await accessFor(businessId, session.user.id, tx);
        const key =
          group === "gst"
            ? "gst.settings.edit"
            : "invoice.settings." +
              ({
                salesNumbering: "sales_numbering",
                purchaseNumbering: "purchase_numbering",
              }[group as "salesNumbering" | "purchaseNumbering"] ?? group) +
              ".edit";
        if (
          !context ||
          !permits(context.access, key) ||
          (resetNumbering &&
            !permits(context.access, "invoice.settings.numbering.reset"))
        )
          return "You cannot change these settings.";
        const where = { id: businessId, suspendedAt: null };
        const business = await tx.business.findUnique({
          where,
          select: { invoicePreferences: true },
        });
        if (!business) return "Business unavailable.";
        const current = readInvoicePreferences(business.invoicePreferences);
        const patch = Object.fromEntries(
          invoicePreferenceGroups[group].map((key) => [key, values[key]]),
        );
        const updated = parseInvoicePreferences({ ...current, ...patch });
        if (!updated) return "Check the invoice settings and try again.";
        if (group === "bank" && updated.defaultPaymentAccountId) {
          const account = await invoicePaymentAccount(
            tx,
            businessId,
            context.access,
            updated.defaultPaymentAccountId,
            updated.currency,
          );
          if (typeof account === "string") return account;
        }
        if (
          group === "currency" &&
          updated.currency !== current.currency &&
          current.defaultPaymentAccountId
        ) {
          const account = await tx.paymentAccount.findFirst({
            where: {
              id: current.defaultPaymentAccountId,
              businessId,
              archived: false,
              currency: updated.currency,
            },
            select: { id: true },
          });
          if (!account) delete updated.defaultPaymentAccountId;
        }
        if (group === "salesNumbering" || group === "purchaseNumbering") {
          const prior = current[group];
          const numbering = updated[group];
          numbering.nextNumber =
            resetNumbering === true || prior.nextNumber === prior.startsAt
              ? numbering.startsAt
              : prior.nextNumber;
          if (
            !validInvoiceNumbering(
              numbering,
              group === "salesNumbering" ? "SALE" : "PURCHASE",
            )
          ) {
            return "Use letters, numbers, slashes, or hyphens and keep the complete invoice number within 16 characters.";
          }
        }
        await tx.business.update({
          where,
          data: { invoicePreferences: updated },
        });
        return updated;
      },
      { isolationLevel: "Serializable" },
    );
  } catch {
    return "Could not save invoice settings. Refresh the page and try again.";
  }
}
