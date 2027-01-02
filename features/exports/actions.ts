"use server";

import { headers } from "next/headers";
import { getCustomerSession } from "@/lib/customer-session";
import { db } from "@/lib/db";
import {
  accessFor,
  consumeMonthly,
  invoicePermission,
  permits,
} from "@/features/business-team/access";
import {
  reportPermissions,
  type BusinessAccess,
} from "@/features/business-team/permissions";
import { filingFeatures } from "@/features/gst-ledger/filing/filing-documents";
import { readBusinessLedger } from "@/features/workspace/read-business-ledger";
import { invoiceFile } from "./invoice-file";
import { resolvePaymentFooter } from "@/features/invoices/server/payment-footer";
import { readInvoicePreferences } from "@/features/invoices/configuration/invoice-preferences";
import type { InvoiceDraft } from "@/features/invoices/domain/invoice";
import { barcodeFile } from "./barcode-file";
import { reportFile } from "./report-file";
import { accountFile } from "@/features/payments/accounts/report";
import type { FileRequest, ExportFile, ReportRequest } from "./contract";

const reports = new Set(Object.values(reportPermissions));
const filings = new Set(Object.values(filingFeatures));
const denied = "Your role or plan does not allow this export.";

function reportAllowed(access: BusinessAccess, request: ReportRequest) {
  const { feature, action, generator, filters } = request;
  if (
    typeof feature !== "string" ||
    typeof generator !== "boolean" ||
    !["print", "download", "export_csv"].includes(action) ||
    !filters ||
    typeof filters !== "object" ||
    Array.isArray(filters) ||
    Object.keys(filters).length > 16 ||
    Object.values(filters).some(
      (value) => typeof value !== "string" || value.length > 512,
    )
  )
    return false;
  if (
    generator &&
    !["view", "generate", action].every((key) =>
      permits(access, "reports.generator." + key),
    )
  )
    return false;
  if (!permits(access, feature + ".view")) return false;
  if (feature.startsWith("reports.") && reports.has(feature))
    return permits(access, feature + "." + action);
  if (filings.has(feature) || feature === "gst.reconciliation")
    return action !== "print" && permits(access, feature + "." + action);
  if (!reports.has(feature) || !feature.startsWith("gst.")) return false;
  return action === "print"
    ? permits(access, "gst.summary.print")
    : action === "export_csv" &&
        (generator ||
          ["gst.output", "gst.input", "gst.parties"].includes(feature)) &&
        permits(access, "gst.register.export_csv");
}

export async function exportDocument(
  businessId: string,
  request: FileRequest,
): Promise<ExportFile | string> {
  const session = await getCustomerSession({ headers: await headers() });
  if (!session || typeof businessId !== "string" || !businessId || !request)
    return denied;
  try {
    return await db.$transaction(
      async (tx) => {
        const context = await accessFor(businessId, session.user.id, tx);
        if (!context) return denied;
        const { access, business } = context;
        const can = (key: string) => permits(access, key);
        if (request.kind === "invoice") {
          const { type, action, invoiceId, preview } = request;
          if (
            !["SALE", "PURCHASE"].includes(type) ||
            !["download", "share"].includes(action) ||
            !can(invoicePermission(type, action))
          )
            return denied;
          if (invoiceId !== undefined) {
            if (
              typeof invoiceId !== "string" ||
              !invoiceId ||
              preview ||
              !can(invoicePermission(type, "view"))
            )
              return denied;
            const record = await tx.builtInvoice.findFirst({
              where: { id: invoiceId, businessId, entryId: null },
              select: { document: true, template: true },
            });
            if (
              !record ||
              (record.document as { type?: string })?.type !== type
            )
              return denied;
            return invoiceFile(request, business, record);
          }
          if (
            !preview ||
            !["create", "edit", "draft.save"].some((key) =>
              can(invoicePermission(type, key)),
            )
          )
            return denied;
          let saved: InvoiceDraft | undefined;
          if (preview.editingId) {
            if (
              typeof preview.editingId !== "string" ||
              !can(invoicePermission(type, "edit")) ||
              !can(invoicePermission(type, "view"))
            )
              return denied;
            const source = await tx.builtInvoice.findFirst({
              where: {
                id: preview.editingId,
                businessId,
                status: "saved",
                entryId: null,
              },
              select: { document: true },
            });
            saved = source?.document as InvoiceDraft | undefined;
            if (saved?.type !== type) return denied;
          }
          const settings = readInvoicePreferences(business.invoicePreferences);
          const error = await resolvePaymentFooter(
            tx,
            businessId,
            access,
            preview.draft,
            settings.bankDetails,
            saved,
          );
          if (error) return error;
          return invoiceFile(request, business, undefined, saved);
        }
        if (request.kind === "barcode") {
          if (
            !can("barcode.view") ||
            !can("barcode.download") ||
            !request.print ||
            !Number.isInteger(request.print.copies) ||
            request.print.copies < 1 ||
            request.print.copies > 500 ||
            typeof request.itemId !== "string"
          )
            return denied;
          const item = request.itemId
            ? await tx.catalogItem.findFirst({
                where: {
                  id: request.itemId,
                  userId: business.ownerId,
                  OR: [
                    { teamBusinessId: businessId },
                    ...(access.owner ? [{ teamBusinessId: null }] : []),
                  ],
                },
                select: {
                  name: true,
                  sku: true,
                  barcode: true,
                  barcodeFormat: true,
                },
              })
            : null;
          if (request.itemId && !item) return denied;
          const savedCode =
            item &&
            item.barcode === request.code &&
            item.barcodeFormat === request.format;
          const generatedCode =
            can("barcode.generate") &&
            request.format === "CODE128" &&
            /^I-[A-F0-9]{12}$/.test(request.code);
          if (!can("barcode.edit") && !savedCode && !generatedCode)
            return denied;
          if (
            !(await consumeMonthly(
              tx,
              businessId,
              access,
              "monthly_barcode_labels",
              request.print.copies,
            ))
          )
            return "Your monthly barcode label limit has been reached.";
          return barcodeFile(request, business.name, item, access);
        }
        if (request.kind !== "report" || !reportAllowed(access, request))
          return denied;
        if (
          request.feature === "reports.account_ledger" &&
          !can("payments.accounts.view")
        )
          return denied;
        if (
          !(await consumeMonthly(
            tx,
            businessId,
            access,
            "monthly_report_exports",
          ))
        )
          return "Your monthly report export limit has been reached.";
        if (request.feature === "reports.account_ledger")
          return accountFile(tx, business, access, request);
        const ledger = await readBusinessLedger(tx, context);
        return reportFile(tx, business, ledger, request);
      },
      { isolationLevel: "Serializable", timeout: 30000 },
    );
  } catch {
    return "Could not prepare this export. Check the filters and try again.";
  }
}
