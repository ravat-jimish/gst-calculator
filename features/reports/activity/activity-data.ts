import {
  calculateInvoice,
  type InvoiceCurrency,
} from "@/features/invoices/domain/invoice";
import type { InvoiceRecord } from "@/features/invoices/domain/invoice-record";
import type { Receivables } from "@/features/payments/receivables";
import type { CachedEntry } from "@/lib/ledger-data";
import { invoiceAmounts, totalTax } from "@/lib/gst";
import { validDate } from "@/lib/period";
import type {
  Account,
  StandaloneEntry,
} from "@/features/payments/accounts/model";

export type ActivityRow = {
  id: string;
  date: string;
  type: "SALE" | "PURCHASE";
  currency: InvoiceCurrency;
  party: string;
  partyKey: string;
  amount: bigint;
  reference: string;
  invoices: { id: string; number: string; allocated?: bigint }[];
  standalone?: string;
  taxable?: bigint;
  gst?: bigint;
};

export function invoiceActivity(
  data: Receivables,
  records: readonly InvoiceRecord[],
  entries?: ReadonlyMap<string, CachedEntry>,
): ActivityRow[] {
  const byId = new Map(records.map((record) => [record.id, record]));
  return data.invoices.map((invoice) => {
    const record = byId.get(invoice.id);
    const source = record?.ledgerSource;
    const entry = source ? entries?.get(source.entryId) : undefined;
    const totals =
      record && !source ? calculateInvoice(record.draft) : undefined;
    const recorded = entry
      ? invoiceAmounts(
          entry.inclusivePaise ?? entry.taxablePaise,
          entry.rateBps,
          entry.interstate,
          entry.inclusivePaise !== null,
        )
      : undefined;
    return {
      id: invoice.id,
      date: invoice.date,
      type: invoice.type,
      currency: invoice.format?.currency ?? "INR",
      party: invoice.customer,
      partyKey: invoice.customerKey,
      amount: invoice.total,
      reference: invoice.number,
      taxable: totals?.taxable ?? recorded?.taxablePaise,
      gst: totals
        ? totalTax(totals.tax)
        : recorded
          ? totalTax(recorded.tax)
          : undefined,
      invoices: [{ id: invoice.id, number: invoice.number }],
    };
  });
}

export function cashActivity(data: Receivables): ActivityRow[] {
  const byId = new Map(data.invoices.map((invoice) => [invoice.id, invoice]));
  return data.receipts.flatMap((receipt) => {
    const groups = new Map<string, ActivityRow>();
    for (const allocation of receipt.allocations) {
      const invoice = byId.get(allocation.invoiceId);
      if (!invoice) continue;
      const currency = invoice.format?.currency ?? "INR";
      const key = JSON.stringify([invoice.type, currency, invoice.customerKey]);
      const row = groups.get(key) ?? {
        id: receipt.id + key,
        date: receipt.date,
        type: invoice.type,
        currency,
        party: invoice.customer,
        partyKey: invoice.customerKey,
        amount: 0n,
        reference: receipt.reference,
        invoices: [],
      };
      row.amount += allocation.amount;
      row.invoices.push({
        id: invoice.id,
        number: invoice.number,
        allocated: allocation.amount,
      });
      groups.set(key, row);
    }
    return [...groups.values()];
  });
}

export function standaloneActivity(
  entries: StandaloneEntry[],
  accounts: Account[],
): ActivityRow[] {
  const byId = new Map(accounts.map((account) => [account.id, account]));
  return entries.flatMap((entry) => {
    const account = byId.get(entry.accountId);
    if (!account) return [];
    return [
      {
        id: "standalone:" + entry.id,
        date: entry.date,
        currency: account.currency as InvoiceCurrency,
        type: entry.amount > 0n ? "SALE" : "PURCHASE",
        amount: entry.amount > 0n ? entry.amount : -entry.amount,
        party: "Standalone · " + account.name,
        partyKey: "account:" + account.id,
        reference: entry.reference,
        standalone: entry.description,
        invoices: [],
      },
    ];
  });
}

export function activityPeriod(date: string, grouping: "month" | "week") {
  if (grouping === "month") return date.slice(0, 7) + "-01";
  const day = validDate(date);
  if (!day) return date;
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}

export function activityTimeline(
  rows: ActivityRow[],
  from: string,
  to: string,
  grouping: "month" | "week",
) {
  const periods = new Map<string, { SALE: bigint; PURCHASE: bigint }>();
  const start = validDate(activityPeriod(from, grouping));
  if (!start || !validDate(to) || from > to) return [];
  for (const date = start; date.toISOString().slice(0, 10) <= to;) {
    periods.set(date.toISOString().slice(0, 10), { SALE: 0n, PURCHASE: 0n });
    if (grouping === "month") date.setUTCMonth(date.getUTCMonth() + 1);
    else date.setUTCDate(date.getUTCDate() + 7);
  }
  for (const row of rows) {
    const value = periods.get(activityPeriod(row.date, grouping));
    if (value) value[row.type] += row.amount;
  }
  return [...periods];
}
