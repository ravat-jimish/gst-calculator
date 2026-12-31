import {
  invoiceDefaults,
  formatInvoiceAmount,
} from "@/features/invoices/domain/invoice";
import type { ActivityRow } from "../activity/activity-data";
export function partyBalances(
  invoices: ActivityRow[],
  payments: ActivityRow[],
  direction: "SALE" | "PURCHASE",
  from: string,
  asOf: string,
  search: string,
  includeZero: boolean,
) {
  const groups = new Map<
    string,
    {
      party: string;
      currency: ActivityRow["currency"];
      opening: bigint;
      movement: bigint;
    }
  >();
  function add(rows: ActivityRow[], multiplier: bigint) {
    for (const row of rows) {
      if (row.type !== direction || row.date > asOf) continue;
      const key = JSON.stringify([row.partyKey, row.currency]);
      const group = groups.get(key) ?? {
        party: row.party,
        currency: row.currency,
        opening: 0n,
        movement: 0n,
      };
      if (row.date < from) group.opening += row.amount * multiplier;
      else group.movement += row.amount * multiplier;
      groups.set(key, group);
    }
  }
  if (from <= asOf) {
    add(invoices, direction === "SALE" ? 1n : -1n);
    add(payments, direction === "SALE" ? -1n : 1n);
  }
  const rows = [...groups]
    .filter(
      ([, group]) =>
        group.party.toLowerCase().includes(search.trim().toLowerCase()) &&
        (includeZero ||
          group.opening !== 0n ||
          group.opening + group.movement !== 0n),
    )
    .sort(
      ([, a], [, b]) =>
        a.party.localeCompare(b.party) || a.currency.localeCompare(b.currency),
    );
  const totals = new Map<
    ActivityRow["currency"],
    { opening: bigint; closing: bigint }
  >();
  for (const [, row] of rows) {
    const sum = totals.get(row.currency) ?? { opening: 0n, closing: 0n };
    sum.opening += row.opening;
    sum.closing += row.opening + row.movement;
    totals.set(row.currency, sum);
  }
  const format = (value: bigint, currency: ActivityRow["currency"]) =>
    formatInvoiceAmount(value < 0n ? -value : value, {
      ...invoiceDefaults,
      currency,
    }) + (value < 0n ? " Cr." : value > 0n ? " Dr." : "");
  return { rows, totals, format };
}
