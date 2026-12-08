"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { rupees } from "../lib/gst";
import { invoiceUnits } from "../lib/invoice-builder";
import { deleteItem, saveItem, type CatalogItem } from "./item-actions";
import { useLedger } from "./ledger-context";
import { LoadingLabel } from "./loading-indicator";
import { useToast } from "./toast";

type ItemDialog = { mode: "add" } | { mode: "edit" | "delete"; item: CatalogItem };

export function Items() {
  const { items, commit } = useLedger();
  const [dialog, setDialog] = useState<ItemDialog>();
  const [search, setSearch] = useState("");
  const toast = useToast();

  const query = search.trim().toLowerCase();
  const sorted = [...items.values()].filter((item) => [item.name, item.hsnSac, item.description].some((value) =>
    value.toLowerCase().includes(query))).sort((a, b) => a.name.localeCompare(b.name));
  return <>
    <header className="builder-heading item-catalog-heading">
      <h1>Items</h1>
      {items.size > 0 && <input className="item-catalog-search" type="search" aria-label="Search items"
        placeholder="Search by name, HSN/SAC, or description" value={search} onChange={(event) => setSearch(event.target.value)} />}
      <button type="button" className="button-with-icon" onClick={() => setDialog({ mode: "add" })}>
        <Plus aria-hidden /> Add item
      </button>
    </header>
    {sorted.length ? <ul className="invoice-records item-catalog">
        {sorted.map((item) => <li key={item.id} className="panel item-catalog-card">
          <div className="builder-heading">
            <h2>{item.name}</h2>
            <div className="invoice-list-actions">
              <button type="button" className="icon-button" aria-label={`Edit ${item.name}`}
                onClick={() => setDialog({ mode: "edit", item })}><Pencil aria-hidden /></button>
              <button type="button" className="icon-button" aria-label={`Delete ${item.name}`}
                onClick={() => setDialog({ mode: "delete", item })}><Trash2 aria-hidden /></button>
            </div>
          </div>
          {item.description && <p className="muted">{item.description}</p>}
          <dl className="item-catalog-details">
            <div><dt>Base price</dt><dd>{rupees(item.basePricePaise)}</dd></div>
            <div><dt>GST</dt><dd>{item.gstRateBps / 100}%</dd></div>
            <div><dt>Unit</dt><dd>{invoiceUnits.find(([code]) => code === item.unit)?.[1] ?? item.unit}</dd></div>
            <div><dt>HSN/SAC</dt><dd>{item.hsnSac || "—"}</dd></div>
          </dl>
        </li>)}
      </ul> : <p className="panel muted" role="status">{items.size ? "No items match your search." :
        "Add your first product or service. Your catalog is shared across your businesses."}</p>}
    {dialog && <ItemEditor dialog={dialog} onClose={() => setDialog(undefined)} onSaved={(item) => {
      commit({ kind: "item", value: item });
      toast(dialog.mode === "add" ? "Item added." : "Item updated.");
    }} onDeleted={(id) => {
      commit({ kind: "delete-item", id });
      toast("Item deleted.");
    }} />}
  </>;
}

function ItemEditor({ dialog, onClose, onSaved, onDeleted }: {
  dialog: ItemDialog; onClose: () => void; onSaved: (item: CatalogItem) => void; onDeleted: (id: string) => void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const item = dialog.mode === "add" ? undefined : dialog.item;
  const deleting = dialog.mode === "delete";

  useEffect(() => { if (!modal.current?.open) modal.current?.showModal(); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError("");
    setPending(true);
    try {
      if (dialog.mode === "delete") {
        const result = await deleteItem(dialog.item.id);
        if (result) return setError(result);
        onDeleted(dialog.item.id);
      } else {
        const result = await saveItem(item?.id ?? null, new FormData(event.currentTarget));
        if (typeof result === "string") return setError(result);
        onSaved(result);
      }
      modal.current?.close();
    } catch {
      setError(deleting ? "Could not delete the item. Try again." : "Could not save the item. Try again.");
    } finally {
      setPending(false);
    }
  }

  return <dialog ref={modal} className="workspace-dialog builder-party-dialog" aria-labelledby="item-catalog-editor"
    onClose={onClose} onCancel={(event) => { if (pending) event.preventDefault(); }}>
    <form className="stack" onSubmit={submit}>
      <h2 id="item-catalog-editor">{dialog.mode === "add" ? "Add item" : deleting ? "Delete item" : "Edit item"}</h2>
      {deleting ? <p>Delete <strong>{item?.name}</strong> from your catalog?</p> :
        <fieldset className="builder-party-fields item-catalog-fields" disabled={pending}>
          <label>Name<input name="name" maxLength={120} required defaultValue={item?.name} autoFocus /></label>
          <label>HSN/SAC<input name="hsnSac" maxLength={8} pattern="[0-9]{4,8}" inputMode="numeric" defaultValue={item?.hsnSac} placeholder="Optional" /></label>
          <label>Unit<select name="unit" defaultValue={item?.unit ?? "NOS"}>
            {invoiceUnits.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select></label>
          <label>Base price (₹)<input name="basePrice" type="number" min="0" max="999999999999.99" step="0.01" inputMode="decimal"
            defaultValue={item ? rupees(item.basePricePaise).replace(/[₹,]/g, "") : undefined} required /></label>
          <label>GST (%)<input name="gstRate" type="number" min="0" max="100" step="0.01" inputMode="decimal"
            defaultValue={item ? item.gstRateBps / 100 : undefined} required /></label>
          <label>Description<textarea name="description" rows={2} maxLength={500} defaultValue={item?.description} placeholder="Optional" /></label>
        </fieldset>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="builder-party-actions">
        <button type="button" className="secondary" disabled={pending} onClick={() => modal.current?.close()}>Cancel</button>
        <button type="submit" disabled={pending}>
          <LoadingLabel pending={pending} label={deleting ? "Deleting…" : "Saving…"}>{deleting ? "Delete" : "Save item"}</LoadingLabel>
        </button>
      </div>
    </form>
  </dialog>;
}
