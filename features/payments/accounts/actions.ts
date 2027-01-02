"use server";

import { db } from "@/lib/db";
import { decimalToHundredths } from "@/lib/gst";
import { todayInIndia, validDate } from "@/lib/period";
import {
  accessFor,
  permits,
  sessionAccess,
  invoicePermission,
} from "@/features/business-team/access";
import {
  invoiceCurrencies,
  type InvoiceDraft,
} from "@/features/invoices/domain/invoice";
import { cachedReceiptSelect, toCachedReceipt } from "../receivables";
import { accountKinds, accountSelect, canTransfer } from "./model";
import { readAccountBooks, validatePaymentAccount } from "./store";
import { parseDetails } from "./details";

const denied = "Your role or plan does not permit this action.";
const changed = "The account or entry changed. Refresh and try again.";
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export async function loadAccounts(businessId: string) {
  const context = await sessionAccess(businessId, "payments.accounts.view");
  if (!context) return denied;
  return readAccountBooks(db, businessId, context.access);
}

export async function saveAccount(businessId: string, form: FormData) {
  const id = String(form.get("id") ?? "");
  const permission = id ? "payments.accounts.edit" : "payments.accounts.create";
  const context = await sessionAccess(businessId, permission);
  if (!context || !permits(context.access, "payments.accounts.view"))
    return denied;
  const name = String(form.get("name") ?? "")
    .trim()
    .replace(/\s+/g, " ");
  const kind = String(form.get("kind") ?? "");
  const currency = String(form.get("currency") ?? "");
  if (
    !name ||
    name.length > 80 ||
    !Object.hasOwn(accountKinds, kind) ||
    !Object.hasOwn(invoiceCurrencies, currency)
  )
    return "Enter a name, account type and currency.";
  const archived = !!id && form.get("archived") === "on";
  const details = parseDetails(kind, form);
  if (typeof details === "string") return details;
  try {
    return await db.$transaction(
      async (tx) => {
        const fresh = await accessFor(businessId, context.actorId, tx);
        if (
          !fresh ||
          !permits(fresh.access, permission) ||
          !permits(fresh.access, "payments.accounts.view")
        )
          return denied;
        if (id) {
          const previous = await tx.paymentAccount.findFirst({
            where: { id, businessId },
          });
          if (
            !previous ||
            previous.updatedAt.toISOString() !== form.get("version")
          )
            return changed;
          if (previous.currency !== currency)
            return "Create a separate account for a different currency.";
          await tx.paymentAccount.update({
            where: { id, businessId },
            data: { name, kind, archived, details },
          });
        } else {
          await tx.paymentAccount.create({
            data: { businessId, name, kind, currency, details },
          });
        }
        return tx.paymentAccount.findMany({
          where: { businessId },
          select: accountSelect,
          orderBy: { name: "asc" },
        });
      },
      { isolationLevel: "Serializable" },
    );
  } catch {
    return "Could not save the account. Check that the name is unique for this business.";
  }
}

export async function saveAccountEntry(businessId: string, form: FormData) {
  const id = String(form.get("id") ?? "");
  const version = String(form.get("version") ?? "");
  const permission = version
    ? "payments.accounts.entry.edit"
    : "payments.accounts.entry.create";
  const context = await sessionAccess(businessId, permission);
  if (!context) return denied;
  const accountId = String(form.get("accountId") ?? "");
  const date = String(form.get("date") ?? "");
  const amountMinor = decimalToHundredths(
    String(form.get("amount") ?? "").trim(),
  );
  const direction = String(form.get("direction") ?? "");
  const description = String(form.get("description") ?? "").trim();
  const reference = String(form.get("reference") ?? "").trim();
  if (
    !uuid.test(id) ||
    !validDate(date) ||
    date > todayInIndia() ||
    !amountMinor ||
    amountMinor < 0n ||
    !["CREDIT", "DEBIT"].includes(direction) ||
    !description ||
    description.length > 200 ||
    reference.length > 120
  )
    return "Enter a description, a valid date and a positive amount with up to two decimal places.";
  const data = {
    accountId,
    date,
    amountMinor,
    direction,
    description,
    reference,
  };
  try {
    return await db.$transaction(
      async (tx) => {
        const fresh = await accessFor(businessId, context.actorId, tx);
        if (
          !fresh ||
          !permits(fresh.access, permission) ||
          !permits(fresh.access, "payments.accounts.view") ||
          !permits(
            fresh.access,
            direction === "CREDIT"
              ? "payments.receive.create"
              : "payments.pay.create",
          )
        )
          return denied;
        const account = await tx.paymentAccount.findFirst({
          where: { id: accountId, businessId, archived: false },
        });
        if (!account) return "Choose an active account.";
        const existing = await tx.accountEntry.findUnique({ where: { id } });
        if (version) {
          if (
            !existing ||
            existing.accountId !== accountId ||
            existing.updatedAt.toISOString() !== version
          )
            return changed;
          if (
            !permits(
              fresh.access,
              existing.direction === "CREDIT"
                ? "payments.receive.create"
                : "payments.pay.create",
            )
          )
            return denied;
          await tx.accountEntry.update({ where: { id, accountId }, data });
        } else if (existing) {
          if (
            existing.accountId !== accountId ||
            existing.amountMinor !== amountMinor ||
            existing.date !== date ||
            existing.direction !== direction ||
            existing.reference !== reference ||
            existing.description !== description
          )
            return changed;
        } else {
          await tx.accountEntry.create({ data: { id, ...data } });
        }
        return {
          id,
          accountId,
          date,
          description,
          reference,
          amount: direction === "CREDIT" ? amountMinor : -amountMinor,
        };
      },
      { isolationLevel: "Serializable" },
    );
  } catch {
    return "Could not save the entry. Refresh the ledger and try again.";
  }
}

export async function transferMoney(businessId: string, form: FormData) {
  const context = await sessionAccess(businessId, "payments.accounts.transfer");
  if (!context || !canTransfer(context.access)) return denied;
  const id = String(form.get("id") ?? "");
  const sourceId = String(form.get("sourceId") ?? "");
  const destinationId = String(form.get("destinationId") ?? "");
  const date = String(form.get("date") ?? "");
  const reference = String(form.get("reference") ?? "").trim();
  const amountMinor = decimalToHundredths(
    String(form.get("amount") ?? "").trim(),
  );
  if (!sourceId || !destinationId || sourceId === destinationId)
    return "Choose two different accounts.";
  if (
    !uuid.test(id) ||
    !validDate(date) ||
    date > todayInIndia() ||
    !amountMinor ||
    amountMinor < 0n ||
    reference.length > 120
  )
    return "Enter a valid date and a positive amount with up to two decimal places.";
  try {
    return await db.$transaction(
      async (tx) => {
        const fresh = await accessFor(businessId, context.actorId, tx);
        if (!fresh || !canTransfer(fresh.access)) return denied;
        const accounts = await tx.paymentAccount.findMany({
          where: {
            businessId,
            id: { in: [sourceId, destinationId] },
            archived: false,
          },
          select: { currency: true },
        });
        if (accounts.length !== 2)
          return "Select two active accounts in this business.";
        if (accounts[0].currency !== accounts[1].currency)
          return "Transfers require accounts in the same currency.";
        // One record represents both sides. A retry with the same ID must match exactly.
        const data = {
          id,
          businessId,
          sourceId,
          destinationId,
          date,
          reference,
          amountMinor,
          currency: accounts[0].currency,
        };
        const result = await tx.accountTransfer.createMany({
          data,
          skipDuplicates: true,
        });
        if (result.count === 0) {
          const existing = await tx.accountTransfer.findFirst({
            where: data,
            select: { id: true },
          });
          if (!existing)
            return "This transfer was already recorded with different details.";
        }
        return null;
      },
      { isolationLevel: "Serializable" },
    );
  } catch {
    return "Could not confirm the transfer. Retry with the same details.";
  }
}

export async function assignPayment(
  businessId: string,
  receiptId: string,
  previous: string | null,
  accountId: string,
) {
  const context = await sessionAccess(businessId, "payments.accounts.assign");
  if (!context || !accountId || typeof accountId !== "string") return denied;
  try {
    return await db.$transaction(
      async (tx) => {
        const fresh = await accessFor(businessId, context.actorId, tx);
        if (
          !fresh ||
          !permits(fresh.access, "payments.accounts.assign") ||
          !permits(fresh.access, "payments.history.view")
        )
          return denied;
        const receipt = await tx.paymentReceipt.findFirst({
          where: { id: receiptId, businessId },
          select: {
            accountId: true,
            allocations: {
              select: { invoice: { select: { document: true } } },
            },
          },
        });
        if (
          !receipt ||
          receipt.accountId !== previous ||
          !receipt.allocations.length
        )
          return changed;
        const draft = receipt.allocations[0].invoice.document as InvoiceDraft;
        if (
          !permits(fresh.access, invoicePermission(draft.type, "view")) ||
          !permits(
            fresh.access,
            draft.type === "SALE"
              ? "payments.receive.create"
              : "payments.pay.create",
          )
        )
          return denied;
        const issue = await validatePaymentAccount(
          tx,
          fresh.access,
          businessId,
          accountId,
          draft.format?.currency ?? "INR",
        );
        if (issue) return issue;
        const updated = await tx.paymentReceipt.update({
          where: { id: receiptId, businessId, accountId: previous },
          data: { accountId },
          select: cachedReceiptSelect,
        });
        return toCachedReceipt(updated);
      },
      { isolationLevel: "Serializable" },
    );
  } catch {
    return changed;
  }
}
