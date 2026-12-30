"use server";

import { db } from "@/lib/db";
import { getCustomerSession } from "@/lib/customer-session";
import { headers } from "next/headers";
import {
  accessFor,
  consumeMonthly,
  permits,
  invoicePermission,
} from "./access";
import type { InvoiceDraft } from "@/features/invoices/domain/invoice";

export async function authorizeExport(
  businessId: string,
  permission: string,
  amount = 1,
  generatorPermission?: string,
): Promise<string | null> {
  const session = await getCustomerSession({ headers: await headers() });
  if (!session) return "Sign in again.";
  const barcode = permission === "barcode.download";
  if (
    !barcode &&
    !/^(reports\.[a-z_]+\.(print|download|export_csv|email)|gst\.(summary\.print|register\.export_csv|reconciliation\.(download|export_csv)|filing\.[a-z0-9_]+\.(download|export_csv)))$/.test(
      permission,
    )
  )
    return "Invalid export request.";
  if (
    generatorPermission &&
    !/^reports\.generator\.(print|download|export_csv|email)$/.test(
      generatorPermission,
    )
  )
    return "Invalid export request.";
  try {
    return await db.$transaction(
      async (tx) => {
        const context = await accessFor(businessId, session.user.id, tx);
        if (
          !context ||
          !permits(context.access, permission) ||
          (generatorPermission && !permits(context.access, generatorPermission))
        )
          return "Your role or plan does not allow this export.";
        if (
          !(await tx.businessPermission.findUnique({
            where: { key: permission },
            select: { key: true },
          }))
        )
          return "Invalid export request.";
        const view = barcode
          ? "barcode.view"
          : permission.startsWith("reports.") ||
              permission.startsWith("gst.filing.") ||
              permission.startsWith("gst.reconciliation.")
            ? permission.slice(0, permission.lastIndexOf(".")) + ".view"
            : null;
        const gstSummary =
          permission === "gst.summary.print" ||
          permission === "gst.register.export_csv";
        if (
          (gstSummary &&
            ![
              "overview",
              "output",
              "input",
              "parties",
              "settlement",
              "review",
            ].some((key) => permits(context.access, "gst." + key + ".view"))) ||
          (view && !permits(context.access, view)) ||
          (generatorPermission &&
            (!permits(context.access, "reports.generator.view") ||
              !permits(context.access, "reports.generator.generate")))
        )
          return "Your role or plan does not allow this export.";
        if (
          !(await consumeMonthly(
            tx,
            businessId,
            context.access,
            barcode ? "monthly_barcode_labels" : "monthly_report_exports",
            barcode ? amount : 1,
          ))
        )
          return "Your monthly export limit has been reached.";
        return null;
      },
      { isolationLevel: "Serializable" },
    );
  } catch {
    return "Could not authorize the export. Try again.";
  }
}

export async function authorizeInvoiceExport(
  businessId: string,
  type: "SALE" | "PURCHASE",
  mode: "download" | "share",
  invoiceId?: string,
): Promise<string | null> {
  const session = await getCustomerSession({ headers: await headers() });
  if (
    !session ||
    !["SALE", "PURCHASE"].includes(type) ||
    !["download", "share"].includes(mode)
  )
    return "Invoice export is unavailable.";
  const context = await accessFor(businessId, session.user.id);
  if (!context || !permits(context.access, invoicePermission(type, mode)))
    return "Your role or plan does not allow this invoice export.";
  if (invoiceId) {
    const record = await db.builtInvoice.findFirst({
      where: { id: invoiceId, businessId },
      select: { document: true },
    });
    if (
      !record ||
      (record.document as InvoiceDraft).type !== type ||
      !permits(context.access, invoicePermission(type, "view"))
    )
      return "Invoice export is unavailable.";
  } else if (
    !["create", "edit", "draft.save"].some((action) =>
      permits(context.access, invoicePermission(type, action)),
    )
  ) {
    return "Your role or plan does not allow this invoice preview export.";
  }
  return null;
}
