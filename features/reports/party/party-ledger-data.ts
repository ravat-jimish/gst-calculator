import type { ActivityRow } from "../activity/activity-data";

export function partyLedger(
  invoices: ActivityRow[],
  payments: ActivityRow[],
  from: string,
  through: string,
) {
  const events = [
    ...invoices.map((row) => ({ ...row, payment: false })),
    ...payments.map((row) => ({ ...row, payment: true })),
  ]
    .filter((row) => row.date <= through)
    .sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        Number(a.payment) - Number(b.payment) ||
        a.id.localeCompare(b.id),
    );
  let opening = 0n,
    balance = 0n,
    debitTotal = 0n,
    creditTotal = 0n;
  const rows = [];
  for (const event of events) {
    const isDebit = event.payment
      ? event.type === "PURCHASE"
      : event.type === "SALE";
    const debit = isDebit ? event.amount : 0n;
    const credit = isDebit ? 0n : event.amount;
    balance += debit - credit;
    if (event.date < from) {
      opening = balance;
      continue;
    }
    debitTotal += debit;
    creditTotal += credit;
    rows.push({ ...event, debit, credit, balance });
  }
  return { opening, balance, debitTotal, creditTotal, rows };
}
