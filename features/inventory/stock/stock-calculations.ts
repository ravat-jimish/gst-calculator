import {
  invoiceDecimal,
  invoiceQuantity,
  type InvoiceDraft,
  type InvoiceLine,
} from "@/features/invoices/domain/invoice";

export type Movement = {
  id: string;
  sequence: bigint;
  businessId: string;
  itemId: string;
  invoiceId: string | null;
  lineId: number | null;
  date: string;
  kind: string;
  quantityMilli: bigint;
  valuePaise: bigint | null;
  reason: string;
};

export function activeInvoiceMovements(history: Iterable<Movement>) {
  const active = new Map<number, Movement>();
  for (const row of [...history].sort((a, b) =>
    a.sequence < b.sequence ? -1 : 1,
  )) {
    if (row.lineId === null) continue;
    if (row.kind === "Correction") {
      active.delete(row.lineId);
    } else if (row.kind === "Invoice adjustment") {
      const old = active.get(row.lineId);
      if (old)
        active.set(row.lineId, {
          ...old,
          quantityMilli: old.quantityMilli + row.quantityMilli,
          valuePaise:
            old.valuePaise === null || row.valuePaise === null
              ? null
              : old.valuePaise + row.valuePaise,
        });
    } else {
      active.set(row.lineId, row);
    }
  }
  return active;
}

export function stockBalance(movements: Iterable<Movement>, itemId: string) {
  let quantity = 0n;
  let value: bigint | null = 0n;
  const entries = [...movements]
    .filter((row) => row.itemId === itemId)
    .sort((a, b) => (a.sequence < b.sequence ? -1 : 1));
  for (const row of entries) {
    quantity += row.quantityMilli;
    if (quantity === 0n) value = 0n;
    else if (quantity < 0n || value === null || row.valuePaise === null)
      value = null;
    else value += row.valuePaise;
  }
  return { quantity, value: value !== null && value < 0n ? null : value };
}

export function roundRatio(value: bigint, denominator: bigint) {
  return (value + denominator / 2n) / denominator;
}

export function stockIssueCost(
  balance: ReturnType<typeof stockBalance>,
  quantity: bigint,
) {
  if (balance.value === null || quantity <= 0n || balance.quantity < quantity)
    return null;
  return roundRatio(balance.value * quantity, balance.quantity);
}

export function quantityText(value: bigint) {
  const magnitude = value < 0n ? -value : value;
  const fraction = (magnitude % 1000n)
    .toString()
    .padStart(3, "0")
    .replace(/0+$/, "");
  return `${value < 0n ? "−" : ""}${(magnitude / 1000n).toLocaleString("en-IN")}${fraction ? "." + fraction : ""}`;
}

export function lineStockQuantity(line: InvoiceLine, draft: InvoiceDraft) {
  return (
    invoiceQuantity(line.stockQuantity ?? line.quantity) *
    (draft.type === "SALE" ? -1n : 1n)
  );
}

export function linePurchaseValue(line: InvoiceLine, draft: InvoiceDraft) {
  return (draft.format?.currency ?? "INR") === "INR"
    ? roundRatio(
        invoiceQuantity(line.stockQuantity ?? line.quantity) *
          (invoiceDecimal(line.price) ?? 0n),
        1000n,
      )
    : null;
}

export function validStockQuantity(line: InvoiceLine) {
  return (
    line.stockQuantity === undefined ||
    (/^\d{1,9}(?:\.\d{1,3})?$/.test(line.stockQuantity) &&
      invoiceQuantity(line.stockQuantity) <= invoiceQuantity(line.quantity))
  );
}

export function marginBasisPoints(revenue: bigint, cost: bigint) {
  if (revenue <= 0n) return null;
  const profit = (revenue - cost) * 10000n;
  return Number(
    profit < 0n ? -roundRatio(-profit, revenue) : roundRatio(profit, revenue),
  );
}

export function parseStockLines(value: string): InvoiceLine[] | null {
  if (!value) return [];
  if (value.length > 100000) return null;
  try {
    const rows: unknown = JSON.parse(value);
    if (!Array.isArray(rows) || rows.length > 200) return null;
    const ids = new Set<number>();
    const lines: InvoiceLine[] = [];
    for (const row of rows) {
      if (
        !row ||
        !Number.isSafeInteger(row.id) ||
        row.id < 1 ||
        row.id > 2147483647 ||
        ids.has(row.id) ||
        typeof row.description !== "string" ||
        !row.description.trim() ||
        row.description.length > 180 ||
        typeof row.quantity !== "string" ||
        !invoiceQuantity(row.quantity) ||
        typeof row.price !== "string" ||
        invoiceDecimal(row.price) === null ||
        typeof row.rate !== "string" ||
        invoiceDecimal(row.rate) === null ||
        invoiceDecimal(row.rate)! > 10000n ||
        typeof row.hsn !== "string" ||
        (row.hsn && !/^\d{4,8}$/.test(row.hsn)) ||
        typeof row.unit !== "string" ||
        !row.unit ||
        row.unit.length > 12 ||
        (row.catalogItemId !== undefined &&
          (typeof row.catalogItemId !== "string" ||
            !row.catalogItemId ||
            row.catalogItemId.length > 80)) ||
        (row.stockQuantity !== undefined &&
          (typeof row.stockQuantity !== "string" || !validStockQuantity(row)))
      )
        return null;
      ids.add(row.id);
      lines.push({
        id: row.id,
        description: row.description.trim(),
        unit: row.unit,
        hsn: row.hsn,
        quantity: row.quantity,
        price: row.price,
        rate: row.rate,
        ...(row.catalogItemId ? { catalogItemId: row.catalogItemId } : {}),
        ...(row.stockQuantity !== undefined
          ? { stockQuantity: row.stockQuantity }
          : {}),
      });
    }
    return lines;
  } catch {
    return null;
  }
}

export function decimalPrice(paise: bigint) {
  return `${paise / 100n}.${String(paise % 100n).padStart(2, "0")}`;
}
