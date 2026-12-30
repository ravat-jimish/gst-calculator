"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";
import {
  invoiceDecimal,
  invoiceQuantity,
  type InvoiceLine,
} from "@/features/invoices/domain/invoice";
import { invoiceAmounts, rupees } from "@/lib/gst";
import {
  decimalPrice,
  roundRatio,
} from "@/features/inventory/stock/stock-calculations";
import { todayInIndia } from "@/lib/period";
import { useLedger } from "@/app/ledger-context";
import type { InvoiceFields } from "@/features/invoices/domain/invoice-draft";

export function InvoiceStockFields({
  purchase,
  editingPostedInvoice,
  initialLines,
  initialTrack,
  initialDate,
  invoiceTotal,
  interstate,
  suggestions,
}: {
  purchase: boolean;
  editingPostedInvoice: boolean;
  initialLines?: InvoiceLine[];
  initialTrack?: boolean;
  initialDate?: string;
  invoiceTotal?: bigint;
  interstate: boolean;
  suggestions?: InvoiceFields["suggestedItems"];
}) {
  const { items } = useLedger();
  const [lines, setLines] = useState(initialLines ?? []);
  const [track, setTrack] = useState(initialTrack ?? !editingPostedInvoice);
  const [date, setDate] = useState(initialDate || todayInIndia());
  const [opened, setOpened] = useState(false);
  const total = lines.reduce((sum, line) => {
    const base = roundRatio(
      invoiceQuantity(line.quantity) * (invoiceDecimal(line.price) ?? 0n),
      1000n,
    );
    return (
      sum +
      invoiceAmounts(
        base,
        Number(invoiceDecimal(line.rate) ?? 0n),
        interstate,
        false,
      ).totalPaise
    );
  }, 0n);
  const catalog = [...items.values()].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const update = (id: number, fields: Partial<InvoiceLine>) =>
    setLines((value) =>
      value.map((line) => (line.id === id ? { ...line, ...fields } : line)),
    );
  const fieldLines = lines.filter(
    (line) =>
      line.catalogItemId && items.get(line.catalogItemId)?.trackInventory,
  );
  return (
    <details
      className="invoice-stock-fields"
      open={opened}
      onToggle={(event) => setOpened(event.currentTarget.open)}
      onInvalidCapture={() => setOpened(true)}
    >
      <summary>
        <span>
          {lines.length ? `Invoice items (${lines.length})` : "Add items"}
        </span>
        <ChevronDown className="dropdown-chevron" aria-hidden />
      </summary>
      <input
        type="hidden"
        name="inventoryLines"
        value={JSON.stringify(lines)}
      />
      {track && fieldLines.length > 0 && (
        <input type="hidden" name="inventoryTrack" value="on" />
      )}
      <div className="stack">
        {!lines.length && !!suggestions?.length && (
          <button
            type="button"
            className="secondary"
            onClick={() =>
              setLines(
                suggestions.map((line, index) => ({
                  ...line,
                  id: index + 1,
                  unit: "NOS",
                })),
              )
            }
          >
            Review {suggestions.length} scanned items
          </button>
        )}
        {lines.map((line) => (
          <fieldset className="panel invoice-entry-fields" key={line.id}>
            <label className="invoice-entry-wide">
              Item
              <select
                value={line.catalogItemId ?? ""}
                onChange={(event) => {
                  const item = items.get(event.target.value);
                  if (!item) {
                    update(line.id, {
                      catalogItemId: undefined,
                      stockQuantity: undefined,
                    });
                    return;
                  }
                  const price =
                    (purchase
                      ? item.purchasePricePaise
                      : item.sellingPricePaise) ?? item.basePricePaise;
                  const scanned = Boolean(
                    line.description && !line.catalogItemId,
                  );
                  update(line.id, {
                    catalogItemId: item.id,
                    description: item.name,
                    hsn: item.hsnSac || line.hsn,
                    unit: item.unit,
                    price: scanned ? line.price : decimalPrice(price),
                    rate: scanned ? line.rate : String(item.gstRateBps / 100),
                  });
                }}
              >
                <option value="">Select from Item Master</option>
                {line.catalogItemId && !items.has(line.catalogItemId) && (
                  <option value={line.catalogItemId}>{line.description}</option>
                )}
                {catalog.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                    {item.sku ? ` · ${item.sku}` : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="invoice-entry-wide">
              Description
              <input
                value={line.description}
                maxLength={180}
                required
                onChange={(event) =>
                  update(line.id, { description: event.target.value })
                }
              />
            </label>
            <label>
              Quantity
              <input
                type="number"
                min=".001"
                max="999999999.999"
                step=".001"
                value={line.quantity}
                onChange={(e) => update(line.id, { quantity: e.target.value })}
                required
              />
            </label>
            <label>
              Unit price before GST
              <input
                type="number"
                min="0"
                max="999999999999.99"
                step=".01"
                value={line.price}
                onChange={(e) => update(line.id, { price: e.target.value })}
                required
              />
            </label>
            <label>
              GST rate (%)
              <input
                type="number"
                min="0"
                max="100"
                step=".01"
                value={line.rate}
                onChange={(e) => update(line.id, { rate: e.target.value })}
                required
              />
            </label>
            {track &&
              line.catalogItemId &&
              items.get(line.catalogItemId)?.trackInventory && (
                <label>
                  {purchase ? "Quantity received" : "Quantity issued"}
                  <input
                    type="number"
                    min="0"
                    max={line.quantity}
                    step=".001"
                    value={line.stockQuantity ?? line.quantity}
                    onChange={(e) =>
                      update(line.id, {
                        stockQuantity:
                          e.target.value === "" ? undefined : e.target.value,
                      })
                    }
                  />
                </label>
              )}
            <button
              className="secondary"
              type="button"
              onClick={() =>
                setLines((value) => value.filter(({ id }) => id !== line.id))
              }
            >
              Remove line
            </button>
          </fieldset>
        ))}
        <button
          type="button"
          className="secondary"
          disabled={!catalog.length || lines.length >= 200}
          onClick={() =>
            setLines((value) => [
              ...value,
              {
                id: Math.max(0, ...value.map((line) => line.id)) + 1,
                description: "",
                quantity: "1",
                price: "",
                rate: "0",
                hsn: "",
                unit: "NOS",
              },
            ])
          }
        >
          Add item
        </button>
        {!catalog.length && (
          <p className="muted">Add an item in Inventory first.</p>
        )}
        {lines.length > 0 && (
          <p>
            Items total {rupees(total)}
            {invoiceTotal !== undefined && invoiceTotal !== total && (
              <span className="muted">
                {" "}
                ·{" "}
                {rupees(
                  total > invoiceTotal
                    ? total - invoiceTotal
                    : invoiceTotal - total,
                )}{" "}
                {total > invoiceTotal ? "above" : "below"} invoice total
              </span>
            )}
          </p>
        )}
        {fieldLines.length > 0 && (
          <label className="checkbox">
            <input
              type="checkbox"
              checked={track}
              onChange={(event) => setTrack(event.target.checked)}
            />
            {purchase ? "Record stock receipt" : "Record stock issue"}
          </label>
        )}
        {track && fieldLines.length > 0 && (
          <>
            <label>
              Stock movement date
              <input
                name="inventoryDate"
                type="date"
                max={todayInIndia()}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </label>
          </>
        )}
        {((track && fieldLines.length > 0) || initialTrack) && (
          <label className="checkbox">
            <input type="checkbox" name="inventoryAllowNegative" /> Allow
            negative stock if there is a shortage
          </label>
        )}
      </div>
    </details>
  );
}
