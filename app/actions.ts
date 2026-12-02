"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Prisma } from "../generated/prisma/client";
import { appPath } from "../lib/app-path";
import { auth } from "../lib/auth";
import { businessConstitutions, businessDetailsUrl } from "../lib/business";
import { db } from "../lib/db";
import { decimalToHundredths, invoiceAmounts } from "../lib/gst";
import { cachedBusinessSelect, cachedEntrySelect, cachedOpeningSelect, toCachedEntry, type LedgerWrite } from "../lib/ledger-data";
import { maxInvoiceBytes } from "../lib/invoice-draft";
import { uploadInvoicePdf } from "../lib/invoice-storage";
import { isInvoicePdf, verifyInvoiceDraft } from "../lib/invoice-token";
import { reportingPeriod, validDate, type PeriodKind } from "../lib/period";
import { viewUrl } from "../lib/views";

function redirectWithinApp(path: string): never {
  // An absolute URL works for both enhanced actions and ordinary form submissions.
  const origin = new URL(process.env.BETTER_AUTH_URL ?? "http://localhost:3000").origin;
  redirect(new URL(appPath(path), origin).href);
}

export async function updateProfile(form: FormData): Promise<LedgerWrite> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return "Sign in again to update your profile.";

  const name = String(form.get("name") ?? "").trim();
  const contactPhone = String(form.get("contactPhone") ?? "").trim();
  const jobTitle = String(form.get("jobTitle") ?? "").trim();
  if (!name || name.length > 100) return "Enter a name with up to 100 characters.";
  if (contactPhone.length > 32 || (contactPhone && !/^\+?[\d ().-]+$/.test(contactPhone))) {
    return "Enter a phone number using digits, spaces, or standard phone punctuation.";
  }
  if (contactPhone && contactPhone.replace(/\D/g, "").length < 5) return "Enter a valid phone number.";
  if (jobTitle.length > 100) return "Keep the job title to 100 characters or fewer.";

  const profile = await db.user.update({
    where: { id: session.user.id },
    data: { name, contactPhone: contactPhone || null, jobTitle: jobTitle || null },
    select: { name: true, contactPhone: true, jobTitle: true },
  });
  return { change: { kind: "profile", value: profile } };
}

export async function saveBusiness(
  context: { month: string; period: PeriodKind; activeBusinessId: string; fromSettings: boolean; editingId?: string },
  form: FormData,
): Promise<LedgerWrite> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return "Your session has expired. Sign in again to save this business.";
  const name = String(form.get("name") ?? "").trim();
  const gstin = String(form.get("gstin") ?? "")
    .trim()
    .toUpperCase();
  const ownerName = String(form.get("ownerName") ?? "").trim();
  const address = String(form.get("address") ?? "").trim();
  const constitution = String(form.get("constitution") ?? "");
  if (
    !name ||
    name.length > 100 ||
    !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)
  ) {
    return "Enter a business name and a 15-character GSTIN in the correct format.";
  }
  if (ownerName.length > 100 || address.length > 500) return "Use up to 100 characters for the owner name and 500 for the address.";
  if (constitution && !businessConstitutions.includes(constitution)) return "Choose a valid business type.";

  const data = { name, gstin, ownerName: ownerName || null, address: address || null, constitution: constitution || null };
  let business;
  try {
    business = context.editingId
      ? await db.business.update({
        where: { id: context.editingId, ownerId: session.user.id },
        data, select: cachedBusinessSelect,
      })
      : await db.business.create({ data: { ...data, ownerId: session.user.id }, select: cachedBusinessSelect });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") return "That GSTIN is already registered on your account.";
      if (error.code === "P2025") return "This business is unavailable.";
      if (error.code === "P2003") return "Your account is unavailable. Sign in again to save this business.";
    }
    console.error("GST Ledger business write failed", {
      operation: context.editingId ? "update" : "create",
      errorName: error instanceof Error ? error.name : "UnknownError",
      code: error instanceof Prisma.PrismaClientKnownRequestError ? error.code : undefined,
    });
    return "Could not save the business. Try again in a moment.";
  }
  const destination = context.editingId
    ? businessDetailsUrl(business.id, context.activeBusinessId, context.month, false, context.period)
    : viewUrl(context.fromSettings ? "settings" : "dashboard", business.id, context.month, "business", context.period);
  return { change: { kind: "business", value: business }, destination };
}

export async function addEntry(businessId: string, period: PeriodKind, form: FormData): Promise<LedgerWrite> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirectWithinApp("/");
  const business = await db.business.findUnique({
    where: { id: businessId, ownerId: session.user.id },
  });
  if (!business) return "This business is unavailable.";

  const invoice = String(form.get("invoice") ?? "").trim();
  const referenceName = String(form.get("referenceName") ?? "").trim();
  if (referenceName.length > 100) return "Keep the reference name to 100 characters or fewer.";
  const date = validDate(String(form.get("date") ?? ""));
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
  const rateBps = Number(rate);
  const interstate = supply === "inter";
  const { taxablePaise } = invoiceAmounts(amount, rateBps, interstate, includesGst);
  const data: Prisma.EntryUncheckedCreateInput = {
    businessId: business.id, invoice, referenceName: referenceName || null, date, type,
    taxablePaise, inclusivePaise: includesGst ? amount : null, rateBps, interstate,
    claimCredit: type === "PURCHASE" && form.get("credit") === "on",
  };
  const pdf = form.get("invoicePdf");
  const token = form.get("invoiceDraft");
  let entry;
  if (pdf || token) {
    if (!(pdf instanceof File) || pdf.size > maxInvoiceBytes || typeof token !== "string" || !await isInvoicePdf(pdf)) {
      return "Select and scan the invoice PDF again.";
    }
    const bytes = new Uint8Array(await pdf.arrayBuffer());
    const draft = verifyInvoiceDraft(token, session.user.id, business.id, bytes);
    if (!draft) return "The PDF draft expired or changed. Scan it again before saving.";
    try {
      entry = await db.entry.findUnique({ where: { id: draft.id, businessId: business.id }, select: cachedEntrySelect });
      if (!entry) {
        const invoiceDocument = await uploadInvoicePdf(draft.id, pdf, bytes);
        const invoiceExtraction = JSON.parse(JSON.stringify(draft.extraction)) as Prisma.InputJsonValue;
        entry = await db.entry.upsert({
          where: { id: draft.id },
          create: { id: draft.id, ...data, invoiceDocument, invoiceExtraction },
          update: {}, select: cachedEntrySelect,
        });
      }
    } catch {
      return "Could not save the PDF and entry. Your draft is still here. Try saving again.";
    }
  } else {
    entry = await db.entry.create({ data, select: cachedEntrySelect });
  }
  return { change: { kind: "entry", value: toCachedEntry(entry) }, destination: viewUrl(entry.type === "SALE" ? "sales" : "purchases", business.id, entry.date.toISOString().slice(0, 7), undefined, period) + `&saved=${entry.id}` };
}

export async function saveOpeningCredit(
  businessId: string,
  month: string,
  period: PeriodKind,
  form: FormData,
): Promise<LedgerWrite> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirectWithinApp("/");
  const business = await db.business.findUnique({
    where: { id: businessId, ownerId: session.user.id },
  });
  if (!business || reportingPeriod(month, period).startMonth !== month)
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
