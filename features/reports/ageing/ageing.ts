import type { Receivables } from "@/features/payments/receivables";
import { validDate } from "@/lib/period";

export const ageingBuckets = [
  "Not overdue",
  "1–30 days",
  "31–60 days",
  "61–90 days",
  "Over 90 days",
  "No due date",
] as const;

export function ageBalances(
  data: Receivables,
  asOf: string,
  type: "SALE" | "PURCHASE",
) {
  const cutoff = validDate(asOf);
  if (!cutoff) return [];
  const paid = new Map<string, bigint>();
  for (const receipt of data.receipts) {
    if (receipt.date > asOf) continue;
    for (const line of receipt.allocations)
      paid.set(line.invoiceId, (paid.get(line.invoiceId) ?? 0n) + line.amount);
  }
  return data.invoices
    .flatMap((invoice) => {
      const received = paid.get(invoice.id) ?? 0n;
      const balance = invoice.total - received;
      if (invoice.type !== type || invoice.date > asOf || balance <= 0n)
        return [];
      const due = invoice.dueDate ? validDate(invoice.dueDate) : null;
      const days = due ? (+cutoff - +due) / 86_400_000 : null;
      const bucket =
        days === null
          ? ageingBuckets[5]
          : days <= 0
            ? ageingBuckets[0]
            : days <= 30
              ? ageingBuckets[1]
              : days <= 60
                ? ageingBuckets[2]
                : days <= 90
                  ? ageingBuckets[3]
                  : ageingBuckets[4];
      return [{ ...invoice, paid: received, balance, bucket }];
    })
    .sort(
      (a, b) =>
        (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") ||
        a.date.localeCompare(b.date),
    );
}
