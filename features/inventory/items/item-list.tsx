"use client";

import { permits } from "@/features/business-team/permissions";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo } from "react";
import { useLedger } from "@/app/ledger-context";
import { rupees } from "@/lib/gst";
import {
  invoiceQuantity,
  invoiceUnits,
} from "@/features/invoices/domain/invoice";
import {
  quantityText,
  roundRatio,
  stockBalance,
  type Movement,
} from "@/features/inventory/stock/stock-calculations";
import type { CatalogItem } from "./item-data";
import type { ItemDialog } from "./item-editor";

export const defaultItemFilters = { stock: "", unit: "" };

export function unitLabel(unit: string) {
  return invoiceUnits.find(([code]) => code === unit)?.[1] ?? unit;
}

export function ItemList({
  businessId,
  movements,
  catalog,
  query,
  itemFilters,
  onEdit,
  onAdjust,
}: {
  businessId?: string;
  movements: Movement[];
  catalog: CatalogItem[];
  query: string;
  itemFilters: typeof defaultItemFilters;
  onEdit: (dialog: ItemDialog) => void;
  onAdjust: (item: CatalogItem) => void;
}) {
  const { items, invoices, stockLevels, access } = useLedger();
  const permission = businessId ? access[businessId] : undefined;
  const can = (key: string) => !permission || permits(permission, key);
  const stock = new Map<string, bigint>();
  for (const record of invoices.values()) {
    if (
      record.businessId !== businessId ||
      record.status !== "saved" ||
      !record.draft.trackStock
    )
      continue;
    for (const line of record.draft.lines) {
      if (
        record.draft.stockDate ||
        !line.catalogItemId ||
        items.get(line.catalogItemId)?.unit !== line.unit
      )
        continue;
      const quantity =
        invoiceQuantity(line.quantity) *
        (record.draft.type === "PURCHASE" ? 1n : -1n);
      stock.set(
        line.catalogItemId,
        (stock.get(line.catalogItemId) ?? 0n) + quantity,
      );
    }
  }
  const balances = useMemo(() => {
    const byItem = new Map<string, Movement[]>();
    for (const movement of movements) {
      const history = byItem.get(movement.itemId) ?? [];
      history.push(movement);
      byItem.set(movement.itemId, history);
    }
    return new Map(
      [...items.keys()].map((id) => [
        id,
        stockBalance(byItem.get(id) ?? [], id),
      ]),
    );
  }, [items, movements]);
  const low = (item: CatalogItem) => {
    const threshold = stockLevels.get(
      `${businessId}:${item.id}`,
    )?.reorderAtMilli;
    return (
      can("inventory.stock.view") &&
      item.trackInventory &&
      threshold !== undefined &&
      balances.get(item.id)!.quantity <= threshold
    );
  };
  const sorted = catalog.filter((item) => {
    const quantity = balances.get(item.id)!.quantity;
    const stockMatches = {
      "": true,
      in: item.trackInventory && quantity > 0n,
      out: item.trackInventory && quantity <= 0n,
      low: low(item),
      untracked: !item.trackInventory,
    };
    return (
      stockMatches[itemFilters.stock as keyof typeof stockMatches] &&
      (!itemFilters.unit || item.unit === itemFilters.unit) &&
      [item.name, item.hsnSac, item.description, item.sku ?? ""].some((value) =>
        value.toLowerCase().includes(query),
      )
    );
  });
  const stockLabel = (id: string) => {
    const balance = balances.get(id);
    return can("inventory.stock.view") &&
      balance &&
      businessId &&
      items.get(id)?.trackInventory
      ? quantityText(balance.quantity)
      : null;
  };
  const stockDetails = (item: CatalogItem) => {
    const details: string[] = [];
    const balance = balances.get(item.id);
    const earlier = stock.get(item.id);
    if (low(item)) details.push("Low stock");
    if (
      can("inventory.valuation.view") &&
      balance &&
      balance.quantity > 0n &&
      balance.value !== null
    ) {
      details.push(
        rupees(roundRatio(balance.value * 1000n, balance.quantity)) +
          " / unit cost",
      );
    }
    if (can("inventory.stock.view") && earlier !== undefined)
      details.push(quantityText(earlier) + " earlier net movement");
    return details;
  };
  const itemActions = (item: CatalogItem) => (
    <div className="invoice-list-actions">
      {businessId &&
        item.trackInventory &&
        [
          "adjust",
          "opening.create",
          "threshold.edit",
          "damage.create",
          "return_in",
          "return_out",
        ].some((action) => can("inventory.stock." + action)) && (
          <button
            type="button"
            className="icon-button"
            title="Adjust stock"
            aria-label={`Adjust stock for ${item.name}`}
            onClick={() => onAdjust(item)}
          >
            <Plus aria-hidden />
          </button>
        )}
      {can("inventory.items.edit") && (
        <button
          type="button"
          className="icon-button"
          aria-label={`Edit ${item.name}`}
          onClick={() => onEdit({ mode: "edit", item })}
        >
          <Pencil aria-hidden />
        </button>
      )}
      {can("inventory.items.delete") && (
        <button
          type="button"
          className="icon-button"
          aria-label={`Delete ${item.name}`}
          onClick={() => onEdit({ mode: "delete", item })}
        >
          <Trash2 aria-hidden />
        </button>
      )}
    </div>
  );
  return sorted.length ? (
    <>
      <ul
        className="invoice-records item-catalog invoice-mobile-records"
        aria-label="Item catalog"
      >
        {sorted.map((item) => (
          <li key={item.id} className="panel item-catalog-card">
            <div className="item-catalog-card-heading">
              <div>
                <h2>{item.name}</h2>
                {item.sku && <small className="muted">SKU {item.sku}</small>}
              </div>
              {itemActions(item)}
            </div>
            {item.description && <p className="muted">{item.description}</p>}
            <dl className="item-catalog-details">
              {stockLabel(item.id) !== null && (
                <div className="item-stock-summary">
                  <dt>Stock on hand</dt>
                  <dd>
                    {stockLabel(item.id)}
                    {low(item) && (
                      <span className="invoice-draft-badge">Low stock</span>
                    )}
                  </dd>
                </div>
              )}
              {can("inventory.purchase_price.view") && (
                <div>
                  <dt>Purchase price</dt>
                  <dd>
                    {rupees(item.purchasePricePaise ?? item.basePricePaise)}
                  </dd>
                </div>
              )}
              {can("inventory.selling_price.view") && (
                <div>
                  <dt>Selling price</dt>
                  <dd>
                    {rupees(item.sellingPricePaise ?? item.basePricePaise)}
                  </dd>
                </div>
              )}
              <div>
                <dt>GST</dt>
                <dd>{item.gstRateBps / 100}%</dd>
              </div>
              <div>
                <dt>Unit</dt>
                <dd>{unitLabel(item.unit)}</dd>
              </div>
              <div>
                <dt>HSN/SAC</dt>
                <dd>{item.hsnSac || "—"}</dd>
              </div>
              {can("inventory.stock.view") && stock.has(item.id) && (
                <div>
                  <dt>Earlier invoice movements</dt>
                  <dd>{quantityText(stock.get(item.id)!)}</dd>
                </div>
              )}
            </dl>
          </li>
        ))}
      </ul>
      <div
        className="invoice-table-scroll"
        role="region"
        aria-label="Item catalog"
        tabIndex={0}
      >
        <table className="invoice-table item-catalog-table">
          <thead>
            <tr>
              <th scope="col">Item</th>
              <th scope="col">HSN/SAC</th>
              <th scope="col">Unit</th>
              {can("inventory.purchase_price.view") && (
                <th scope="col">Purchase price</th>
              )}
              {can("inventory.selling_price.view") && (
                <th scope="col">Selling price</th>
              )}
              <th scope="col">GST</th>
              <th scope="col">Stock on hand</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((item) => {
              const details = stockDetails(item);
              return (
                <tr key={item.id}>
                  <th scope="row">
                    {item.name}
                    {item.sku && <small className="muted">{item.sku}</small>}
                    {item.description && (
                      <small className="muted">{item.description}</small>
                    )}
                  </th>
                  <td>{item.hsnSac || "—"}</td>
                  <td>{unitLabel(item.unit)}</td>
                  {can("inventory.purchase_price.view") && (
                    <td>
                      {rupees(item.purchasePricePaise ?? item.basePricePaise)}
                    </td>
                  )}
                  {can("inventory.selling_price.view") && (
                    <td>
                      {rupees(item.sellingPricePaise ?? item.basePricePaise)}
                    </td>
                  )}
                  <td>{item.gstRateBps / 100}%</td>
                  <td className="item-catalog-stock">
                    <strong>{stockLabel(item.id) ?? "—"}</strong>
                    {details.length > 0 && (
                      <small className="muted">{details.join(" · ")}</small>
                    )}
                  </td>
                  <td>{itemActions(item)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  ) : (
    <p className="panel muted" role="status">
      {items.size
        ? "No items match your search or filters."
        : "Add your first product or service. Your catalog is shared across your businesses."}
    </p>
  );
}
