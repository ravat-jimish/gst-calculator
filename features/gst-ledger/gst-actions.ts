"use server";

import {
  itemInBusiness,
  partyInBusiness,
} from "@/features/business-team/master-scope";
import { documentBytes } from "@/features/subscription/storage";
import {
  accessFor,
  permits,
  invoicePermission,
  consumeMonthly,
} from "@/features/business-team/access";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Prisma } from "@/generated/prisma/client";
import { appPath } from "@/lib/app-path";
import { getCustomerSession } from "@/lib/customer-session";
import { db } from "@/lib/db";
import { decimalToHundredths, invoiceAmounts } from "@/lib/gst";
import {
  createInitialReceipt,
  initialPaymentDetails,
} from "@/features/payments/initial-payment";
import { validatePaymentAccount } from "@/features/payments/accounts/store";
import {
  invoiceSupplyRegions,
  type InvoiceDraft,
} from "@/features/invoices/domain/invoice";
import {
  cachedReceiptSelect,
  invoicePaymentEditError,
  toCachedReceipt,
} from "@/features/payments/receivables";
import { parseStockLines } from "@/features/inventory/stock/stock-calculations";
import {
  InventoryError,
  postInvoiceStock,
} from "@/features/inventory/stock/invoice-stock-posting";
import {
  cachedEntrySelect,
  cachedOpeningSelect,
  toCachedEntry,
  type LedgerWrite,
} from "@/lib/ledger-data";
import { maxInvoiceBytes } from "@/features/invoices/domain/invoice-draft";
import { uploadInvoicePdf } from "@/features/invoices/server/invoice-storage";
import {
  isInvoicePdf,
  verifyInvoiceDraft,
} from "@/features/invoices/server/invoice-token";
import { reportingPeriod, validDate, type PeriodKind } from "@/lib/period";
import { viewUrl } from "@/lib/views";

async function fitsDocumentStorage(
  tx: Prisma.TransactionClient,
  businessId: string,
  limit: number | null | undefined,
  bytes: number,
  excludingId?: string,
) {
  if (limit == null) return true;
  const used = await documentBytes(tx, businessId, excludingId);
  return used + bytes <= limit * 1024 * 1024;
}

function redirectWithinApp(path: string): never {
  // An absolute URL works for both enhanced actions and ordinary form submissions.
  const origin = new URL(process.env.BETTER_AUTH_URL ?? "http://localhost:3000")
    .origin;
  redirect(new URL(appPath(path), origin).href);
}

export async function saveEntry(
  businessId: string,
  period: PeriodKind,
  editId: string | undefined,
  form: FormData,
): Promise<LedgerWrite> {
  const session = await getCustomerSession({ headers: await headers() });
  if (!session) redirectWithinApp("/");
  const context = await accessFor(businessId, session.user.id);
  if (!context) return "This business is unavailable.";
  const { business, access } = context;

  const invoice = String(form.get("invoice") ?? "").trim();
  const referenceName = String(form.get("referenceName") ?? "").trim();
  const date = validDate(String(form.get("date") ?? ""));
  const dueDate = String(form.get("dueDate") ?? "");
  if (
    dueDate &&
    (!validDate(dueDate) || !date || dueDate < date.toISOString().slice(0, 10))
  )
    return "Enter a due date on or after the invoice date.";
  const placeOfSupply = String(form.get("placeOfSupply") ?? "");
  if (
    placeOfSupply &&
    !Object.values(invoiceSupplyRegions)
      .flat()
      .some((region) => region === placeOfSupply)
  )
    return "Select a valid place of supply.";
  const type = form.get("type");
  const supply = form.get("supply");
  const amount = decimalToHundredths(String(form.get("amount") ?? ""));
  const includesGst = form.get("includesGst") === "on";
  const rate = decimalToHundredths(String(form.get("rate") ?? ""));
  if (
    !invoice ||
    invoice.length > 100 ||
    !date ||
    amount === null ||
    amount <= 0n ||
    rate === null ||
    rate > 10000n ||
    (type !== "SALE" && type !== "PURCHASE") ||
    (supply !== "intra" && supply !== "inter")
  ) {
    return "Check the invoice details. Use a positive amount and a GST rate from 0 to 100%.";
  }
  const can = (action: string) =>
    permits(access, invoicePermission(type, action));
  if (
    !can(editId ? "edit" : form.get("invoicePdf") ? "upload" : "quick_entry") ||
    (!editId && !can("post"))
  )
    return "Your role or plan does not allow this invoice action.";
  if (form.get("invoicePdf") && editId && !can("attachment.replace"))
    return "You cannot replace this attachment.";
  if (
    form.get("inventoryTrack") === "on" &&
    !permits(
      access,
      type === "SALE" ? "inventory.stock.issue" : "inventory.stock.receipt",
    )
  )
    return "You cannot record stock.";
  if (
    form.get("inventoryAllowNegative") === "on" &&
    !permits(access, "inventory.stock.negative.allow")
  )
    return "Negative stock requires permission.";
  const rateBps = Number(rate);
  const inventoryLines = parseStockLines(
    String(form.get("inventoryLines") ?? ""),
  );
  if (!inventoryLines)
    return "Check the item quantities, prices, and GST rates.";
  const interstate = supply === "inter";
  const { taxablePaise, totalPaise } = invoiceAmounts(
    amount,
    rateBps,
    interstate,
    includesGst,
  );
  if (
    editId &&
    !(await db.entry.findUnique({
      where: { id: editId, businessId: business.id, type },
      select: { id: true },
    }))
  ) {
    return "This GST invoice is unavailable.";
  }
  const paymentInput = {
    status: editId ? "unpaid" : String(form.get("paymentStatus") ?? "unpaid"),
    amount: String(form.get("paymentAmount") ?? ""),
    date: String(form.get("paymentDate") ?? ""),
    accountId: String(form.get("paymentAccount") ?? ""),
  };
  const paymentValidation = initialPaymentDetails(paymentInput, totalPaise);
  if (typeof paymentValidation === "string") return paymentValidation;
  if (
    paymentValidation &&
    !permits(
      access,
      type === "SALE" ? "payments.receive.create" : "payments.pay.create",
    )
  )
    return "You cannot record this payment.";
  const supplier = type === "PURCHASE";
  const partyId = String(
    form.get(supplier ? "supplierId" : "customerId") ?? "",
  );
  const contact = partyId
    ? await db.tradingParty.findUnique({
        where: {
          id: partyId,
          userId: business.ownerId,
          OR: [{ teamBusinessId: business.id }, { teamBusinessId: null }],
          kind: supplier ? "SUPPLIER" : "CUSTOMER",
        },
      })
    : null;
  if (partyId && !contact)
    return `The selected ${supplier ? "supplier" : "customer"} is unavailable.`;
  if (referenceName.length > 100)
    return "Keep the reference name to 100 characters or fewer.";
  const client = contact
    ? {
        name: contact.name,
        gstin: contact.gstin,
        address: contact.address,
        ...(supplier ? { supplierId: contact.id } : { customerId: contact.id }),
      }
    : { name: referenceName, gstin: "", address: "" };
  const data: Prisma.EntryUncheckedCreateInput = {
    businessId: business.id,
    invoice,
    referenceName: client.name || null,
    date,
    type,
    taxablePaise,
    inclusivePaise: includesGst ? amount : null,
    rateBps,
    interstate,
    claimCredit: type === "PURCHASE" && form.get("credit") === "on",
  };
  const pdf = form.get("invoicePdf");
  const token = form.get("invoiceDraft");
  const requestId = String(form.get("requestId") ?? "");
  if (
    !editId &&
    !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(requestId)
  )
    return "Reopen the invoice form and try again.";
  let uploadId: string | undefined;
  let attachment: Pick<
    Prisma.EntryUncheckedCreateInput,
    "invoiceDocument" | "invoiceExtraction"
  > = {};
  try {
    if (pdf || token) {
      if (
        !(pdf instanceof File) ||
        pdf.size > maxInvoiceBytes ||
        typeof token !== "string" ||
        !(await isInvoicePdf(pdf))
      ) {
        return "Select and scan the invoice PDF again.";
      }
      const bytes = new Uint8Array(await pdf.arrayBuffer());
      const draft = verifyInvoiceDraft(
        token,
        session.user.id,
        business.id,
        bytes,
      );
      if (!draft)
        return "The PDF draft expired or changed. Scan it again before saving.";
      uploadId = draft.id;
      const existing =
        !editId &&
        (await db.entry.findUnique({
          where: { id: draft.id, businessId: business.id },
          select: { id: true },
        }));
      if (
        !existing &&
        !(await fitsDocumentStorage(
          db,
          business.id,
          access.limits.document_storage_mb,
          pdf.size,
          editId,
        ))
      )
        return "Your plan document storage limit has been reached.";
      if (!existing)
        attachment = {
          invoiceDocument: await uploadInvoicePdf(draft.id, pdf, bytes),
          invoiceExtraction: JSON.parse(
            JSON.stringify(draft.extraction),
          ) as Prisma.InputJsonValue,
        };
    }

    const result = await db.$transaction(
      async (tx) => {
        const fresh = await accessFor(business.id, session.user.id, tx);
        if (
          !fresh ||
          !permits(
            fresh.access,
            invoicePermission(
              type,
              editId ? "edit" : pdf ? "upload" : "quick_entry",
            ),
          ) ||
          (!editId && !permits(fresh.access, invoicePermission(type, "post")))
        )
          return "This business is unavailable.";
        const sourceId = editId ?? uploadId ?? requestId;
        const existing = sourceId
          ? await tx.builtInvoice.findUnique({
              where: { entryId: sourceId, businessId: business.id },
              include: { allocations: { select: { amountMinor: true } } },
            })
          : null;
        const previous = existing?.document as InvoiceDraft | undefined;
        if (existing && (!previous || previous.type !== type))
          return "This invoice is unavailable.";
        if (
          editId &&
          pdf &&
          !permits(fresh.access, invoicePermission(type, "attachment.replace"))
        )
          return "You cannot replace this attachment.";
        if (
          paymentValidation &&
          !permits(
            fresh.access,
            type === "SALE" ? "payments.receive.create" : "payments.pay.create",
          )
        )
          return "You cannot record this payment.";
        if (paymentValidation) {
          const issue = await validatePaymentAccount(
            tx,
            fresh.access,
            business.id,
            paymentValidation.accountId,
            "INR",
          );
          if (issue) return issue;
        }
        if (
          (form.get("inventoryTrack") === "on" || previous?.trackStock) &&
          !permits(
            fresh.access,
            type === "SALE"
              ? "inventory.stock.issue"
              : "inventory.stock.receipt",
          )
        )
          return "You cannot record stock.";
        if (
          form.get("inventoryAllowNegative") === "on" &&
          !permits(fresh.access, "inventory.stock.negative.allow")
        )
          return "Negative stock requires permission.";
        if (
          partyId &&
          !permits(
            fresh.access,
            supplier ? "suppliers.view" : "customers.view",
          ) &&
          partyId !==
            (supplier
              ? previous?.client.supplierId
              : previous?.client.customerId)
        )
          return "This party is unavailable in this business.";
        if (
          inventoryLines.some(
            (line) =>
              line.catalogItemId &&
              !previous?.lines.some(
                (old) => old.catalogItemId === line.catalogItemId,
              ),
          ) &&
          !permits(fresh.access, "inventory.items.view")
        )
          return "You cannot link items from the Item Master.";
        if (
          editId &&
          previous &&
          JSON.stringify(previous.lines) !== JSON.stringify(inventoryLines) &&
          !permits(fresh.access, invoicePermission(type, "items.edit"))
        )
          return "You cannot edit invoice items.";
        const ids = [
          ...new Set(
            inventoryLines.flatMap((line) =>
              line.catalogItemId ? [line.catalogItemId] : [],
            ),
          ),
        ];
        if (!fresh.access.owner) {
          if (partyId && !(await partyInBusiness(tx, business.id, partyId)))
            return "This party is unavailable in this business.";
          for (const id of ids)
            if (!(await itemInBusiness(tx, business.id, id)))
              return "This item is unavailable in this business.";
        }
        if (ids.length) {
          const own = await tx.catalogItem.findMany({
            where: {
              id: { in: ids },
              userId: business.ownerId,
              OR: [{ teamBusinessId: business.id }, { teamBusinessId: null }],
            },
            select: { id: true, unit: true },
          });
          if (
            inventoryLines.some(
              (line) =>
                line.catalogItemId &&
                (!own.some((item) => item.id === line.catalogItemId) ||
                  (!own.some(
                    (item) =>
                      item.id === line.catalogItemId && item.unit === line.unit,
                  ) &&
                    !previous?.lines.some(
                      (old) =>
                        old.id === line.id &&
                        old.catalogItemId === line.catalogItemId &&
                        old.unit === line.unit,
                    ))),
            )
          ) {
            return "Choose items from your Item Master.";
          }
        }
        const linkedClient =
          editId &&
          !contact &&
          previous &&
          previous.client.name === referenceName
            ? previous.client
            : client;
        if (editId && previous && existing) {
          const paid = existing.allocations.reduce(
            (sum, line) => sum + line.amountMinor,
            0n,
          );
          const issue = invoicePaymentEditError(
            existing.id,
            previous,
            { ...previous, type, client: linkedClient },
            paid,
            totalPaise,
          );
          if (issue) return issue;
        }
        if (
          !existing &&
          !editId &&
          !(await consumeMonthly(
            tx,
            business.id,
            fresh.access,
            "monthly_invoices",
          ))
        )
          return "Your monthly invoice limit has been reached.";
        if (
          attachment.invoiceDocument &&
          pdf instanceof File &&
          !(await fitsDocumentStorage(
            tx,
            business.id,
            fresh.access.limits.document_storage_mb,
            pdf.size,
            editId,
          ))
        )
          throw new Error("Document storage limit");
        const entry = editId
          ? await tx.entry.update({
              where: { id: editId, businessId: business.id, type },
              data: { ...data, ...attachment },
              select: cachedEntrySelect,
            })
          : await tx.entry.upsert({
              where: { id: sourceId, businessId: business.id, type },
              create: { ...data, ...attachment, id: sourceId },
              update: {},
              select: cachedEntrySelect,
            });
        if (existing && !editId) {
          const receipt = await tx.paymentReceipt.findUnique({
            where: { id: `initial:${existing.id}` },
            select: cachedReceiptSelect,
          });
          const movements = await tx.stockMovement.findMany({
            where: { businessId: business.id, invoiceId: existing.id },
          });
          return {
            entry,
            linked: existing,
            receipt: receipt ? toCachedReceipt(receipt) : undefined,
            movements,
          };
        }
        const total = invoiceAmounts(
          entry.inclusivePaise ?? entry.taxablePaise,
          entry.rateBps,
          entry.interstate,
          entry.inclusivePaise !== null,
        ).totalPaise;
        const payment = initialPaymentDetails(paymentInput, total);
        if (typeof payment === "string") throw new Error(payment);
        const savedName = entry.referenceName ?? "";
        const document: InvoiceDraft = {
          type: entry.type,
          number: entry.invoice,
          date: entry.date.toISOString().slice(0, 10),
          interstate: entry.interstate,
          client:
            linkedClient.name === savedName && entry.type === type
              ? linkedClient
              : { name: savedName, gstin: "", address: "" },
          business: {
            name: business.name,
            gstin: business.gstin,
            address: business.address ?? "",
          },
          ...(dueDate ? { dueDate } : {}),
          placeOfSupply,
          reverseCharge: false,
          lines: inventoryLines,
          trackStock: form.get("inventoryTrack") === "on",
          stockDate: String(form.get("inventoryDate") ?? ""),
          allowNegativeStock: form.get("inventoryAllowNegative") === "on",
        };
        const linked = existing
          ? await tx.builtInvoice.update({
              where: { id: existing.id },
              data: { document, totalMinor: total },
            })
          : await tx.builtInvoice.create({
              data: {
                id: `ledger:${entry.id}`,
                entryId: entry.id,
                businessId: business.id,
                document,
                template: "modern",
                status: "saved",
                totalMinor: total,
              },
            });
        const movements =
          document.trackStock || previous?.trackStock
            ? await postInvoiceStock(tx, business, linked.id, document)
            : undefined;
        const receipt = await createInitialReceipt(
          tx,
          business.id,
          linked.id,
          payment,
        );
        return { entry, linked, receipt, movements };
      },
      { isolationLevel: "Serializable" },
    );
    if (typeof result === "string") return result;
    const { entry, linked, receipt, movements } = result;
    return {
      change: {
        kind: "entry",
        value: toCachedEntry(entry),
        receipt,
        movements,
        invoice: {
          id: linked.id,
          businessId: linked.businessId,
          draft: linked.document as InvoiceDraft,
          template: "modern",
          status: "saved",
          ledgerSource: {
            entryId: entry.id,
            hasPdf: entry.invoiceDocument != null,
            total: linked.totalMinor,
          },
        },
      },
      destination: "/invoices",
      selection: {
        businessId: business.id,
        month: entry.date.toISOString().slice(0, 7),
        period,
      },
    };
  } catch (error) {
    if (error instanceof InventoryError) return error.message;
    if (error instanceof Error && error.message === "Document storage limit")
      return "Your plan document storage limit has been reached.";
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2034"
    )
      return "The invoice or its payments changed while saving. Try again.";
    return "Could not save the invoice and payment. Your form is still here. Try saving again.";
  }
}

export async function saveOpeningCredit(
  businessId: string,
  month: string,
  period: PeriodKind,
  form: FormData,
): Promise<LedgerWrite> {
  const session = await getCustomerSession({ headers: await headers() });
  if (!session) redirectWithinApp("/");
  const context = await accessFor(businessId, session.user.id);
  const business = context?.business;
  if (
    !permits(context?.access, "gst.opening_credit.edit") ||
    !business ||
    reportingPeriod(month, period).startMonth !== month
  )
    return "This business or reporting month is unavailable.";

  const [igst, cgst, state] = ["igst", "cgst", "state"].map((head) =>
    decimalToHundredths(String(form.get(head) || "0")),
  );
  if (igst === null || cgst === null || state === null)
    return "Enter amounts with up to two decimal places.";
  const opening = await db.openingCredit.upsert({
    where: { businessId_month: { businessId: business.id, month } },
    create: { businessId: business.id, month, igst, cgst, state },
    update: { igst, cgst, state },
    select: cachedOpeningSelect,
  });
  return { change: { kind: "opening", value: opening } };
}
