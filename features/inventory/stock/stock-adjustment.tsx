"use client";

import { X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { CatalogItem } from "@/features/inventory/items/item-data";
import { saveStock } from "./stock-actions";
import { useLedger } from "@/app/ledger-context";
import { todayInIndia } from "@/lib/period";
import { LoadingLabel } from "@/app/loading-indicator";
import { useToast } from "@/app/toast";
import { permits } from "@/features/business-team/permissions";

const operations = [
  ["Opening", "opening.create"],
  ["Count", "adjust"],
  ["Damage", "damage.create"],
  ["Return in", "return_in"],
  ["Return out", "return_out"],
  ["Threshold", "threshold.edit"],
] as const;

export function StockAdjustment({
  businessId,
  item,
  hasMovements,
  onClose,
}: {
  businessId: string;
  item: CatalogItem;
  hasMovements: boolean;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const requestId = useRef<string>(undefined);
  const { commit, stockLevels, businesses, access } = useLedger();
  const allowed = operations.filter(
    ([name, action]) =>
      (name !== "Opening" || !hasMovements) &&
      permits(access[businessId], "inventory.stock." + action),
  );
  const [operation, setOperation] = useState<string>(allowed[0]?.[0] ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const toast = useToast();
  const threshold = stockLevels.get(`${businessId}:${item.id}`)?.reorderAtMilli;
  const thresholdText =
    threshold === undefined
      ? ""
      : `${threshold / 1000n}.${(threshold % 1000n).toString().padStart(3, "0")}`;
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    form.set("requestId", (requestId.current ??= crypto.randomUUID()));
    setPending(true);
    setError("");
    try {
      const result = await saveStock(businessId, item.id, form);
      if (typeof result === "string") return setError(result);
      commit(result);
      dialog.current?.close();
      toast(
        operation === "Threshold"
          ? "Low-stock threshold saved."
          : "Stock movement saved.",
      );
    } catch {
      setError("Could not save the stock change. Try again.");
    } finally {
      setPending(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="workspace-dialog inventory-dialog stock-adjustment-dialog"
      aria-labelledby="adjust-stock-title"
      onClose={onClose}
      onCancel={(event) => {
        if (pending) event.preventDefault();
      }}
    >
      <form className="inventory-dialog-form" onSubmit={save}>
        <header className="workspace-dialog-heading inventory-dialog-heading">
          <h2 id="adjust-stock-title">Adjust stock</h2>
          <button
            type="button"
            className="icon-button"
            aria-label="Close stock adjustment"
            disabled={pending}
            onClick={() => dialog.current?.close()}
          >
            <X aria-hidden />
          </button>
        </header>
        <div className="inventory-dialog-context stock-adjustment-context">
          <strong>{item.name}</strong>
          <span>{businesses.get(businessId)?.name}</span>
        </div>
        <fieldset
          className="inventory-dialog-fields stock-adjustment-fields"
          disabled={pending}
        >
          <div className="inventory-field-grid">
            <label>
              Action
              <select
                name="operation"
                value={operation}
                onChange={(e) => setOperation(e.target.value)}
                disabled={pending}
              >
                {allowed.map(([name]) => (
                  <option key={name} value={name}>
                    {name === "Threshold" ? "Low-stock threshold" : name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {operation === "Count"
                ? "Counted quantity"
                : operation === "Threshold"
                  ? "Alert at quantity"
                  : "Quantity"}{" "}
              ({item.unit})
              <input
                key={operation}
                name="quantity"
                type="number"
                min="0"
                max="999999999.999"
                step=".001"
                required
                defaultValue={operation === "Threshold" ? thresholdText : ""}
              />
            </label>
            {operation !== "Threshold" && (
              <>
                <label>
                  Date
                  <input
                    name="date"
                    type="date"
                    defaultValue={todayInIndia()}
                    max={todayInIndia()}
                    required
                  />
                </label>
                {["Opening", "Count", "Return in"].includes(operation) && (
                  <label>
                    Unit cost before GST (₹)
                    <input name="unitCost" type="number" min="0" step=".01" />
                  </label>
                )}
                <label className="inventory-field-wide">
                  Reason
                  <input name="reason" maxLength={180} required />
                </label>
                {permits(
                  access[businessId],
                  "inventory.stock.negative.allow",
                ) && (
                  <label className="checkbox inventory-field-wide inventory-stock-toggle">
                    <input name="allowNegative" type="checkbox" /> Allow
                    negative stock if there is a shortage
                  </label>
                )}
              </>
            )}
          </div>
        </fieldset>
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
            onClick={() => dialog.current?.close()}
          >
            Cancel
          </button>
          <button type="submit" disabled={pending}>
            <LoadingLabel pending={pending} label="Saving…">
              Save
            </LoadingLabel>
          </button>
        </footer>
      </form>
    </dialog>
  );
}
