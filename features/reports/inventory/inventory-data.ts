import {
  invoiceDecimal,
  invoiceQuantity,
} from "@/features/invoices/domain/invoice";
import {
  activeInvoiceMovements,
  marginBasisPoints,
  roundRatio,
  stockBalance,
} from "@/features/inventory/stock/stock-calculations";
import type { Receivables } from "@/features/payments/receivables";
import type { BusinessLedgerData } from "@/lib/ledger-data";
export function inventoryData(
  businessId: string,
  start: string,
  end: string,
  receivables: Receivables,
  invoices: BusinessLedgerData["invoices"],
  items: BusinessLedgerData["memberItems"],
  stockMovements: BusinessLedgerData["stockMovements"],
  itemId: string,
  view: string,
  party: string,
) {
  const inPeriod = (date: string) => date >= start && date < end;
  const movements = [...stockMovements.values()].filter(
    (row) => row.businessId === businessId,
  );
  const invoiceMoves = new Map<string, typeof movements>();
  for (const row of movements) {
    if (!row.invoiceId || row.lineId === null) continue;
    const key = row.invoiceId;
    const bucket = invoiceMoves.get(key) ?? [];
    bucket.push(row);
    invoiceMoves.set(key, bucket);
  }
  const activeByInvoice = new Map(
    [...invoiceMoves].map(([id, history]) => [
      id,
      activeInvoiceMovements(history),
    ]),
  );

  const records = [...invoices.values()].filter(
    (invoice) =>
      invoice.businessId === businessId &&
      invoice.status === "saved" &&
      (invoice.draft.format?.currency ?? "INR") === "INR" &&
      inPeriod(invoice.draft.date) &&
      (view === "all" || invoice.draft.type === view),
  );
  const partyNames = [
    ...new Set(records.map(({ draft }) => draft.client.name).filter(Boolean)),
  ].sort();
  const selected = records.filter(
    ({ draft }) => !party || party === draft.client.name,
  );
  const rows = selected
    .flatMap((record) =>
      record.draft.lines
        .filter((line) => !itemId || line.catalogItemId === itemId)
        .map((line) => {
          const quantity = invoiceQuantity(line.quantity);
          const price = invoiceDecimal(line.price) ?? 0n;
          const amount = roundRatio(quantity * price, 1000n);
          const issue = activeByInvoice.get(record.id)?.get(line.id);
          const cost =
            record.draft.type === "SALE" &&
            issue &&
            issue.itemId === line.catalogItemId &&
            issue.quantityMilli === -quantity &&
            issue.valuePaise !== null
              ? -issue.valuePaise
              : null;
          return { record, line, quantity, price, amount, cost };
        }),
    )
    .sort(
      (a, b) =>
        b.record.draft.date.localeCompare(a.record.draft.date) ||
        a.record.draft.number.localeCompare(b.record.draft.number),
    );

  const sales = rows.filter(({ record }) => record.draft.type === "SALE");
  const purchases = rows.filter(
    ({ record }) => record.draft.type === "PURCHASE",
  );
  const revenue = sales.reduce((sum, row) => sum + row.amount, 0n);
  const purchasesTotal = purchases.reduce((sum, row) => sum + row.amount, 0n);
  const knownCost = sales.every(({ cost }) => cost !== null);
  const cost = sales.reduce((sum, row) => sum + (row.cost ?? 0n), 0n);
  const margin = knownCost ? marginBasisPoints(revenue, cost) : null;
  const selectedIds = new Set(selected.map(({ id }) => id));
  const relatedInvoices = receivables.invoices.filter((invoice) =>
    selectedIds.has(invoice.id),
  );
  const paid = receivables.receipts
    .filter((receipt) => inPeriod(receipt.date))
    .flatMap((receipt) => receipt.allocations)
    .filter(({ invoiceId }) => selectedIds.has(invoiceId))
    .reduce((sum, line) => sum + line.amount, 0n);
  const outstanding = relatedInvoices.reduce(
    (sum, invoice) => sum + invoice.total - invoice.paid,
    0n,
  );
  const valuation = [...items.values()]
    .filter((item) => !itemId || item.id === itemId)
    .map((item) => stockBalance(movements, item.id));
  const knownValuation = valuation.every((item) => item.value !== null);
  const stockValue = valuation.reduce(
    (sum, item) => sum + (item.value ?? 0n),
    0n,
  );
  return {
    partyNames,
    rows,
    revenue,
    purchasesTotal,
    knownCost,
    cost,
    margin,
    paid,
    outstanding,
    knownValuation,
    stockValue,
  };
}
