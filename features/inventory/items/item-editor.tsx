"use client";

import { useLedger } from "@/app/ledger-context";
import { X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { LoadingLabel } from "@/app/loading-indicator";
import { rupees } from "@/lib/gst";
import { decimalPrice } from "@/features/inventory/stock/stock-calculations";
import { permits } from "@/features/business-team/permissions";
import { invoiceUnits } from "@/features/invoices/domain/invoice";
import { deleteItem, saveItem } from "./item-actions";
import type { CatalogItem } from "./item-data";

export type ItemDialog =
  { mode: "add" } | { mode: "edit" | "delete"; item: CatalogItem };

export function ItemEditor({
  dialog,
  onClose,
  onSaved,
  onDeleted,
}: {
  dialog: ItemDialog;
  onClose: () => void;
  onSaved: (item: CatalogItem) => void;
  onDeleted: (id: string) => void;
}) {
  const { workspaceSelection, access } = useLedger();
  const scope = access[workspaceSelection?.businessId ?? ""];
  const modal = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const item = dialog.mode === "add" ? undefined : dialog.item;
  const deleting = dialog.mode === "delete";

  useEffect(() => {
    if (!modal.current?.open) modal.current?.showModal();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError("");
    setPending(true);
    try {
      if (dialog.mode === "delete") {
        const result = await deleteItem(
          dialog.item.id,
          workspaceSelection?.businessId,
        );
        if (result) return setError(result);
        onDeleted(dialog.item.id);
      } else {
        const result = await saveItem(
          item?.id ?? null,
          new FormData(event.currentTarget),
          workspaceSelection?.businessId,
        );
        if (typeof result === "string") return setError(result);
        onSaved(result);
      }
      modal.current?.close();
    } catch {
      setError(
        deleting
          ? "Could not delete the item. Try again."
          : "Could not save the item. Try again.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <dialog
      ref={modal}
      className="workspace-dialog inventory-dialog item-editor-dialog"
      data-delete={deleting}
      aria-labelledby="item-catalog-editor"
      onClose={onClose}
      onCancel={(event) => {
        if (pending) event.preventDefault();
      }}
    >
      <form className="inventory-dialog-form" onSubmit={submit}>
        <header className="workspace-dialog-heading inventory-dialog-heading">
          <h2 id="item-catalog-editor">
            {dialog.mode === "add"
              ? "Add item"
              : deleting
                ? "Delete item"
                : "Edit item"}
          </h2>
          <button
            type="button"
            className="icon-button"
            aria-label="Close item form"
            disabled={pending}
            onClick={() => modal.current?.close()}
          >
            <X aria-hidden />
          </button>
        </header>
        {deleting ? (
          <p className="inventory-dialog-context">
            Delete <strong>{item?.name}</strong> from your catalog?
          </p>
        ) : (
          <fieldset
            className="inventory-dialog-fields item-editor-fields"
            disabled={pending}
          >
            <section
              className="inventory-form-section"
              aria-labelledby="item-details-heading"
            >
              <h3 id="item-details-heading">Item details</h3>
              <div className="inventory-field-grid">
                <label className="inventory-field-wide">
                  Name
                  <input
                    name="name"
                    maxLength={120}
                    required
                    defaultValue={item?.name}
                    autoFocus
                  />
                </label>
                <label>
                  SKU
                  <input
                    name="sku"
                    maxLength={60}
                    defaultValue={item?.sku ?? ""}
                  />
                </label>
                <label>
                  HSN/SAC
                  <input
                    name="hsnSac"
                    maxLength={8}
                    pattern="[0-9]{4,8}"
                    inputMode="numeric"
                    defaultValue={item?.hsnSac}
                    placeholder="Optional"
                  />
                </label>
                <label>
                  Unit
                  <select name="unit" defaultValue={item?.unit ?? "NOS"}>
                    {invoiceUnits.map(([code, label]) => (
                      <option key={code} value={code}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="inventory-field-wide">
                  Description
                  <textarea
                    name="description"
                    rows={2}
                    maxLength={500}
                    defaultValue={item?.description}
                    placeholder="Optional"
                  />
                </label>
              </div>
            </section>
            <section
              className="inventory-form-section"
              aria-labelledby="item-pricing-heading"
            >
              <h3 id="item-pricing-heading">Pricing and stock</h3>
              <div className="inventory-field-grid">
                <label>
                  Base price (₹)
                  <input
                    name="basePrice"
                    type="number"
                    min="0"
                    max="999999999999.99"
                    step="0.01"
                    inputMode="decimal"
                    defaultValue={
                      item
                        ? rupees(item.basePricePaise).replace(/[₹,]/g, "")
                        : undefined
                    }
                    required
                  />
                </label>
                {permits(scope, "inventory.purchase_price.edit") && (
                  <label>
                    Purchase price (₹)
                    <input
                      name="purchasePrice"
                      type="number"
                      min="0"
                      step=".01"
                      defaultValue={
                        item?.purchasePricePaise != null
                          ? decimalPrice(item.purchasePricePaise)
                          : undefined
                      }
                      placeholder="Use base price"
                    />
                  </label>
                )}
                {permits(scope, "inventory.selling_price.edit") && (
                  <label>
                    Selling price (₹)
                    <input
                      name="sellingPrice"
                      type="number"
                      min="0"
                      step=".01"
                      defaultValue={
                        item?.sellingPricePaise != null
                          ? decimalPrice(item.sellingPricePaise)
                          : undefined
                      }
                      placeholder="Use base price"
                    />
                  </label>
                )}
                {permits(scope, "inventory.margin.edit") && (
                  <label>
                    Target margin (%)
                    <input
                      name="targetMargin"
                      type="number"
                      min="0"
                      max="100"
                      step=".01"
                      defaultValue={
                        item?.targetMarginBps != null
                          ? item.targetMarginBps / 100
                          : undefined
                      }
                    />
                  </label>
                )}
                <label>
                  GST (%)
                  <input
                    name="gstRate"
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    inputMode="decimal"
                    defaultValue={item ? item.gstRateBps / 100 : undefined}
                    required
                  />
                </label>
                <label className="checkbox inventory-field-wide inventory-stock-toggle">
                  <input
                    name="trackInventory"
                    type="checkbox"
                    defaultChecked={item?.trackInventory ?? true}
                  />{" "}
                  Track stock
                </label>
              </div>
            </section>
          </fieldset>
        )}
        {error && (
          <p className="error inventory-dialog-error" role="alert">
            {error}
          </p>
        )}
        <footer className="inventory-dialog-actions">
          <button
            type="button"
            className="secondary"
            disabled={pending}
            onClick={() => modal.current?.close()}
          >
            Cancel
          </button>
          <button type="submit" disabled={pending}>
            <LoadingLabel
              pending={pending}
              label={deleting ? "Deleting…" : "Saving…"}
            >
              {deleting ? "Delete" : "Save item"}
            </LoadingLabel>
          </button>
        </footer>
      </form>
    </dialog>
  );
}
