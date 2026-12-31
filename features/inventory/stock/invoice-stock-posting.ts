import type { Prisma } from "@/generated/prisma/client";
import {
  invoiceDecimal,
  invoiceQuantity,
  type InvoiceDraft,
} from "@/features/invoices/domain/invoice";
import {
  activeInvoiceMovements,
  linePurchaseValue,
  lineStockQuantity,
  roundRatio,
  stockBalance,
  stockIssueCost,
  validStockQuantity,
  type Movement,
} from "./stock-calculations";
import { todayInIndia, validDate } from "@/lib/period";

export class InventoryError extends Error {}

export async function postInvoiceStock(
  tx: Prisma.TransactionClient,
  business: { id: string; ownerId: string },
  invoiceId: string,
  draft: InvoiceDraft,
  legacyWithoutStockDate = false,
): Promise<Movement[]> {
  const previous = await tx.stockMovement.findMany({
    where: { businessId: business.id, invoiceId },
    orderBy: { sequence: "asc" },
  });
  const active = activeInvoiceMovements(previous);
  const historicalDate = legacyWithoutStockDate
    ? active.values().next().value?.date
    : undefined;
  // A legacy edit should adjust stock that was posted without backfilling stock never recorded.
  if (legacyWithoutStockDate && !historicalDate) return [];
  const selected = draft.trackStock
    ? draft.lines.filter((line) => line.catalogItemId)
    : [];
  const lines = selected.filter(
    (line) => lineStockQuantity(line, draft) !== 0n,
  );
  if (draft.trackStock && !selected.length)
    throw new InventoryError(
      "Select at least one tracked item to record stock.",
    );
  if (
    selected.some(
      (line) =>
        !invoiceQuantity(line.quantity) ||
        invoiceDecimal(line.price) === null ||
        !validStockQuantity(line),
    )
  ) {
    throw new InventoryError(
      "The stock quantity must be between zero and the invoice quantity.",
    );
  }
  const date = draft.stockDate || historicalDate || draft.date;
  if (lines.length && (!validDate(date) || date > todayInIndia()))
    throw new InventoryError("Enter a valid stock movement date.");
  const ids = [
    ...new Set([
      ...selected.map((line) => line.catalogItemId!),
      ...[...active.values()].map((row) => row.itemId),
    ]),
  ];
  if (!ids.length) return [];
  const [items, balances] = await Promise.all([
    tx.catalogItem.findMany({
      where: {
        userId: business.ownerId,
        id: { in: ids },
        OR: [{ teamBusinessId: business.id }, { teamBusinessId: null }],
      },
    }),
    tx.stockMovement.findMany({
      where: { businessId: business.id, itemId: { in: ids } },
    }),
  ]);
  const byId = new Map(items.map((item) => [item.id, item]));
  const before = new Map(
    ids.map((id) => [id, stockBalance(balances, id).quantity]),
  );
  if (selected.some((line) => !byId.has(line.catalogItemId!)))
    throw new InventoryError("A stock item is no longer in your Item Master.");
  const results: Movement[] = [];
  const append = async (data: Omit<Movement, "id" | "sequence">) => {
    const row = await tx.stockMovement.create({ data });
    balances.push(row);
    results.push(row);
  };
  const handled = new Set<number>();
  for (const [lineId, old] of active) {
    const line = lines.find((entry) => entry.id === lineId);
    const oldItem = byId.get(old.itemId);
    if (
      line &&
      oldItem?.trackInventory &&
      line.catalogItemId === old.itemId &&
      old.date === date &&
      line.unit === oldItem.unit &&
      old.quantityMilli < 0n === (draft.type === "SALE")
    ) {
      handled.add(lineId);
      const change = lineStockQuantity(line, draft) - old.quantityMilli;
      const purchaseValue =
        draft.type === "PURCHASE" ? linePurchaseValue(line, draft) : null;
      if (
        !change &&
        (draft.type === "SALE" || purchaseValue === old.valuePaise)
      )
        continue;
      const balance = stockBalance(balances, old.itemId);
      if (
        change < 0n &&
        balance.quantity + change < 0n &&
        !draft.allowNegativeStock
      ) {
        throw new InventoryError(
          `Insufficient stock for ${oldItem.name}. Confirm negative stock to continue.`,
        );
      }
      let valuePaise: bigint | null = null;
      if (draft.type === "PURCHASE") {
        if (purchaseValue !== null && old.valuePaise !== null)
          valuePaise = purchaseValue - old.valuePaise;
      } else if (change > 0n && old.valuePaise !== null) {
        valuePaise = roundRatio(-old.valuePaise * change, -old.quantityMilli);
      } else if (change < 0n) {
        const cost = stockIssueCost(balance, -change);
        if (cost !== null) valuePaise = -cost;
      }
      await append({
        businessId: business.id,
        itemId: old.itemId,
        invoiceId,
        lineId,
        date: todayInIndia(),
        kind: "Invoice adjustment",
        quantityMilli: change,
        valuePaise,
        reason: draft.number,
      });
      continue;
    }
    await append({
      businessId: business.id,
      itemId: old.itemId,
      invoiceId,
      lineId,
      date: todayInIndia(),
      kind: "Correction",
      quantityMilli: -old.quantityMilli,
      valuePaise: old.valuePaise === null ? null : -old.valuePaise,
      reason: "Reversed previous invoice movement",
    });
  }
  for (const line of lines) {
    if (handled.has(line.id)) continue;
    const item = byId.get(line.catalogItemId!);
    if (item && !item.trackInventory) continue;
    if (!item || item.unit !== line.unit)
      throw new InventoryError(
        "Use the Item Master unit for tracked stock lines.",
      );
    const opening = balances.find(
      (row) => row.itemId === item.id && row.kind === "Opening",
    );
    if (opening && date < opening.date)
      throw new InventoryError(
        "Stock movement date cannot precede the opening balance.",
      );
    const balance = stockBalance(balances, item.id);
    const quantityMilli = lineStockQuantity(line, draft);
    if (
      quantityMilli < 0n &&
      quantityMilli + balance.quantity < 0n &&
      !draft.allowNegativeStock
    ) {
      throw new InventoryError(
        `Insufficient stock for ${item.name}. Confirm negative stock to continue.`,
      );
    }
    const value =
      draft.type === "PURCHASE"
        ? linePurchaseValue(line, draft)
        : stockIssueCost(balance, -quantityMilli);
    await append({
      businessId: business.id,
      itemId: item.id,
      invoiceId,
      lineId: line.id,
      date,
      quantityMilli,
      valuePaise: draft.type === "SALE" && value !== null ? -value : value,
      kind: draft.type === "PURCHASE" ? "Receipt" : "Issue",
      reason: draft.number,
    });
  }
  if (!draft.allowNegativeStock) {
    for (const itemId of ids) {
      const quantity = stockBalance(balances, itemId).quantity;
      if (quantity < 0n && quantity < before.get(itemId)!) {
        throw new InventoryError(
          "This stock correction would leave a negative balance. Confirm negative stock to continue.",
        );
      }
    }
  }
  return results;
}
