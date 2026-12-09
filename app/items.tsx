"use client";

import { ListFilter, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { rupees } from "../lib/gst";
import { invoiceDisplayDate, invoiceQuantity, invoiceUnits } from "../lib/invoice-builder";
import { deleteItem, saveItem, type CatalogItem } from "./item-actions";
import { LedgerLink, useLedger } from "./ledger-context";
import { invoiceSectionUrl } from "../lib/views";
import { LoadingLabel } from "./loading-indicator";
import { useToast } from "./toast";
import { decimalPrice, quantityText, roundRatio, stockBalance } from "../lib/inventory";
import { BarcodeDesigner } from "./barcode-designer";
import { StockAdjustment } from "./stock-adjustment";

type ItemDialog = { mode: "add" } | { mode: "edit" | "delete"; item: CatalogItem };

const defaultItemFilters = { stock: "", unit: "" };
const defaultMovementFilters = { itemId: "", kind: "", from: "", to: "" };

export function Items({ businessId }: { businessId?: string }) {
  const { items, commit, invoices, businesses, stockMovements, stockLevels } = useLedger();
  const [tab, setTab] = useState<"items" | "movements" | "barcodes">("items");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [adjusting, setAdjusting] = useState<CatalogItem>();
  const [itemFilters, setItemFilters] = useState(defaultItemFilters);
  const [movementFilters, setMovementFilters] = useState(defaultMovementFilters);
  const movements = [...stockMovements.values()].filter((row) => row.businessId === businessId);
  const stock = new Map<string, bigint>();
  for (const record of invoices.values()) {
    if (record.businessId !== businessId || record.status !== "saved" || !record.draft.trackStock) continue;
    for (const line of record.draft.lines) {
      if (record.draft.stockDate || !line.catalogItemId || items.get(line.catalogItemId)?.unit !== line.unit) continue;
      const quantity = invoiceQuantity(line.quantity) * (record.draft.type === "PURCHASE" ? 1n : -1n);
      stock.set(line.catalogItemId, (stock.get(line.catalogItemId) ?? 0n) + quantity);
    }
  }
  const [dialog, setDialog] = useState<ItemDialog>();
  const [searches, setSearches] = useState({ items: "", movements: "" });
  const search = tab === "barcodes" ? "" : searches[tab];
  const toast = useToast();

  const query = search.trim().toLowerCase();
  const movementKinds = [...new Set(movements.map((row) => row.kind))].sort();
  const movementItemIds = new Set(movements.map((row) => row.itemId));
  const catalog = [...items.values()].sort((a, b) => a.name.localeCompare(b.name));
  const itemUnits = new Set(catalog.map((item) => item.unit));
  const filtersActive = Object.values(tab === "items" ? itemFilters : movementFilters).some(Boolean);
  const stockLabels: Record<string, string> = { in: "In stock", out: "Out of stock", low: "Low stock", untracked: "Stock tracking off" };
  const movementItem = items.get(movementFilters.itemId);
  const { from, to } = movementFilters;
  const dateLabel = from && to ? `${invoiceDisplayDate(from)} – ${invoiceDisplayDate(to)}`
    : from ? `From ${invoiceDisplayDate(from)}` : to ? `Through ${invoiceDisplayDate(to)}` : null;
  const invalidDateRange = Boolean(movementFilters.from && movementFilters.to && movementFilters.from > movementFilters.to);
  const visibleMovements = tab === "movements" ? movements.filter((row) => {
    if ((movementFilters.itemId && row.itemId !== movementFilters.itemId)
      || (movementFilters.kind && row.kind !== movementFilters.kind)
      || (movementFilters.from && row.date < movementFilters.from)
      || (movementFilters.to && row.date > movementFilters.to)) return false;
    const item = items.get(row.itemId);
    const invoice = row.invoiceId ? invoices.get(row.invoiceId) : undefined;
    return [item?.name, item?.sku, item?.hsnSac, row.reason, invoice?.draft.number]
      .some((value) => value?.toLowerCase().includes(query)) || !query;
  }).sort((a, b) => a.sequence > b.sequence ? -1 : 1) : [];
  const balances = new Map([...items.keys()].map((id) => [id, stockBalance(movements, id)]));
  const low = (item: CatalogItem) => {
    const threshold = stockLevels.get(`${businessId}:${item.id}`)?.reorderAtMilli;
    return item.trackInventory && threshold !== undefined && balances.get(item.id)!.quantity <= threshold;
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
    return stockMatches[itemFilters.stock as keyof typeof stockMatches] && (!itemFilters.unit || item.unit === itemFilters.unit)
      && [item.name, item.hsnSac, item.description, item.sku ?? ""].some((value) => value.toLowerCase().includes(query));
  });
  const unitLabel = (unit: string) => invoiceUnits.find(([code]) => code === unit)?.[1] ?? unit;
  const stockLabel = (id: string) => {
    const balance = balances.get(id);
    return balance && businessId && items.get(id)?.trackInventory ? quantityText(balance.quantity) : null;
  };
  const stockDetails = (item: CatalogItem) => {
    const details: string[] = [];
    const balance = balances.get(item.id);
    const earlier = stock.get(item.id);
    if (low(item)) details.push("Low stock");
    if (balance && balance.quantity > 0n && balance.value !== null) {
      details.push(rupees(roundRatio(balance.value * 1000n, balance.quantity)) + " / unit cost");
    }
    if (earlier !== undefined) details.push(quantityText(earlier) + " earlier net movement");
    return details;
  };
  const itemActions = (item: CatalogItem) => <div className="invoice-list-actions">
    {businessId && item.trackInventory && <button type="button" className="icon-button" title="Adjust stock" aria-label={`Adjust stock for ${item.name}`}
      onClick={() => setAdjusting(item)}><Plus aria-hidden /></button>}
    <button type="button" className="icon-button" aria-label={`Edit ${item.name}`}
      onClick={() => setDialog({ mode: "edit", item })}><Pencil aria-hidden /></button>
    <button type="button" className="icon-button" aria-label={`Delete ${item.name}`}
      onClick={() => setDialog({ mode: "delete", item })}><Trash2 aria-hidden /></button>
  </div>;
  return <>
    <header className="builder-heading item-catalog-heading">
      <h1>Inventory</h1>
      {tab !== "barcodes" && items.size > 0 && <input className="item-catalog-search" type="search" aria-label={tab === "movements" ? "Search movements" : "Search items"}
        placeholder={tab === "movements" ? "Search by item or reference" : "Search by name, SKU, or HSN/SAC"} value={search} onChange={(event) => setSearches({ ...searches, [tab]: event.target.value })} />}
      {tab !== "barcodes" && <div className="payment-heading-actions inventory-heading-actions">
        <button type="button" className="icon-button secondary" aria-label="Inventory filters" aria-expanded={filtersOpen}
          aria-controls="inventory-filters" onClick={() => setFiltersOpen(!filtersOpen)}><ListFilter aria-hidden /></button>
        <button type="button" className="button-with-icon" onClick={() => setDialog({ mode: "add" })}>
          <Plus aria-hidden /> Add item
        </button>
      </div>}
    </header>
    <div className="invoice-list-actions inventory-tabs" role="group" aria-label="Inventory view">
      <button type="button" className={tab === "items" ? undefined : "secondary"} aria-pressed={tab === "items"} onClick={() => setTab("items")}>Items</button>
      <button type="button" className={tab === "movements" ? undefined : "secondary"} aria-pressed={tab === "movements"} onClick={() => setTab("movements")}>Movements</button>
      <button type="button" className={tab === "barcodes" ? undefined : "secondary"} aria-pressed={tab === "barcodes"} onClick={() => setTab("barcodes")}>Barcodes</button>
    </div>
    {tab === "barcodes" ? <BarcodeDesigner /> : <>
    <div className="payment-filter-chips" aria-label={tab === "items" ? "Current item filters" : "Current movement filters"}>
      {tab === "items" ? <>
        <span>{stockLabels[itemFilters.stock] ?? "All stock statuses"}</span>
        <span>{itemFilters.unit ? unitLabel(itemFilters.unit) : "All units"}</span>
      </> : <>
        <span>{movementItem ? movementItem.name + (movementItem.sku ? " · " + movementItem.sku : "") : "All items"}</span>
        <span>{movementFilters.kind || "All movement types"}</span>
        {dateLabel && <span>{dateLabel}</span>}
      </>}
      <button type="button" className="secondary payment-filter-reset" onClick={() => {
        if (tab === "items") setItemFilters(defaultItemFilters);
        else setMovementFilters(defaultMovementFilters);
        setSearches((current) => ({ ...current, [tab]: "" }));
      }}>Reset filters</button>
    </div>
    <div id="inventory-filters" className="panel inventory-filters" hidden={!filtersOpen} role="group" aria-label={tab === "items" ? "Item filters" : "Movement filters"}>
      {tab === "items" ? <>
        <label>Stock status<select value={itemFilters.stock} onChange={(e) => setItemFilters({ ...itemFilters, stock: e.target.value })}>
          <option value="">All stock statuses</option>
          {businessId && <><option value="in">In stock</option><option value="out">Out of stock</option><option value="low">Low stock</option></>}
          <option value="untracked">Stock tracking off</option>
        </select></label>
        <label>Unit<select value={itemFilters.unit} onChange={(e) => setItemFilters({ ...itemFilters, unit: e.target.value })}>
          <option value="">All units</option>
          {invoiceUnits.filter(([unit]) => itemUnits.has(unit)).map(([unit, name]) => <option key={unit} value={unit}>{name}</option>)}
        </select></label>
      </> : <>
        <label>Item<select value={movementFilters.itemId} onChange={(e) => setMovementFilters({ ...movementFilters, itemId: e.target.value })}>
          <option value="">All items</option>
          {catalog.filter((item) => movementItemIds.has(item.id)).map((item) =>
            <option key={item.id} value={item.id}>{item.name}{item.sku ? " · " + item.sku : ""}</option>)}
        </select></label>
        <label>Movement type<select value={movementFilters.kind} onChange={(e) => setMovementFilters({ ...movementFilters, kind: e.target.value })}>
          <option value="">All movement types</option>
          {movementKinds.map((kind) => <option key={kind}>{kind}</option>)}
        </select></label>
        <label>From<input type="date" value={movementFilters.from} max={movementFilters.to || undefined}
          onChange={(e) => setMovementFilters({ ...movementFilters, from: e.target.value })} /></label>
        <label>To<input type="date" value={movementFilters.to} min={movementFilters.from || undefined}
          onChange={(e) => setMovementFilters({ ...movementFilters, to: e.target.value })} /></label>
      </>}
    </div>
    {tab === "movements" ? <section className="panel stack">
      <h2>Stock movements{businessId ? ` for ${businesses.get(businessId)?.name}` : ""}</h2>
      {visibleMovements.length ? <div className="invoice-table-scroll inventory-movement-scroll" role="region" aria-label="Stock movements" tabIndex={0}>
        <table className="invoice-table inventory-movement-table">
          <thead><tr>
            <th scope="col">Date</th><th scope="col">Item</th><th scope="col">Movement</th>
            <th scope="col" className="movement-quantity">Quantity</th><th scope="col">Reference</th>
          </tr></thead>
          <tbody>{visibleMovements.map((row) => {
            const item = items.get(row.itemId);
            const invoice = row.invoiceId ? invoices.get(row.invoiceId) : undefined;
            return <tr key={row.id}>
              <td><time dateTime={row.date}>{row.date}</time></td>
              <th scope="row">{item?.name}</th>
              <td>{row.kind}</td>
              <td className="movement-quantity">{row.quantityMilli > 0n ? "+" : ""}{quantityText(row.quantityMilli)} {item?.unit}</td>
              <td>{invoice ? <LedgerLink href={invoiceSectionUrl("create", businessId) + `&startInvoice=${encodeURIComponent(invoice.id)}`}>{invoice.draft.number}</LedgerLink> : row.reason}</td>
            </tr>;
          })}</tbody>
        </table>
      </div> : <p className="muted" role="status">{invalidDateRange ? "Choose an end date on or after the start date." : query || filtersActive ? "No movements match your search or filters." : "No stock movements for this business."}</p>}
    </section> : sorted.length ? <>
      <ul className="invoice-records item-catalog invoice-mobile-records">
        {sorted.map((item) => <li key={item.id} className="panel item-catalog-card">
          <div className="builder-heading">
            <h2>{item.name}</h2>
            {itemActions(item)}
          </div>
          {item.description && <p className="muted">{item.description}</p>}
          {item.sku && <p className="muted">SKU {item.sku}</p>}
          <dl className="item-catalog-details">
            <div><dt>Purchase price</dt><dd>{rupees(item.purchasePricePaise ?? item.basePricePaise)}</dd></div>
            <div><dt>Selling price</dt><dd>{rupees(item.sellingPricePaise ?? item.basePricePaise)}</dd></div>
            <div><dt>GST</dt><dd>{item.gstRateBps / 100}%</dd></div>
            <div><dt>Unit</dt><dd>{unitLabel(item.unit)}</dd></div>
            <div><dt>HSN/SAC</dt><dd>{item.hsnSac || "—"}</dd></div>
            {stockLabel(item.id) !== null && <div><dt>Stock on hand</dt><dd>{stockLabel(item.id)}{low(item) && " · Low stock"}</dd></div>}
            {stock.has(item.id) && <div><dt>Earlier invoice movements</dt><dd>{quantityText(stock.get(item.id)!)}</dd></div>}
          </dl>
        </li>)}
      </ul>
      <div className="invoice-table-scroll" role="region" aria-label="Item catalog" tabIndex={0}>
        <table className="invoice-table item-catalog-table">
          <thead><tr>
            <th scope="col">Item</th><th scope="col">HSN/SAC</th><th scope="col">Unit</th><th scope="col">Purchase price</th>
            <th scope="col">Selling price</th><th scope="col">GST</th><th scope="col">Stock on hand</th><th scope="col">Actions</th>
          </tr></thead>
          <tbody>{sorted.map((item) => {
            const details = stockDetails(item);
            return <tr key={item.id}>
            <th scope="row">{item.name}{item.sku && <small className="muted">{item.sku}</small>}{item.description && <small className="muted">{item.description}</small>}</th>
            <td>{item.hsnSac || "—"}</td><td>{unitLabel(item.unit)}</td><td>{rupees(item.purchasePricePaise ?? item.basePricePaise)}</td>
            <td>{rupees(item.sellingPricePaise ?? item.basePricePaise)}</td><td>{item.gstRateBps / 100}%</td>
            <td className="item-catalog-stock">
              <strong>{stockLabel(item.id) ?? "—"}</strong>
              {details.length > 0 && <small className="muted">{details.join(" · ")}</small>}
            </td><td>{itemActions(item)}</td>
          </tr>;
          })}</tbody>
        </table>
      </div>
      </> : <p className="panel muted" role="status">{items.size ? "No items match your search or filters." :
        "Add your first product or service. Your catalog is shared across your businesses."}</p>}
    </>}
    {dialog && <ItemEditor dialog={dialog} onClose={() => setDialog(undefined)} onSaved={(item) => {
      commit({ kind: "item", value: item });
      toast(dialog.mode === "add" ? "Item added." : "Item updated.");
    }} onDeleted={(id) => {
      commit({ kind: "delete-item", id });
      toast("Item deleted.");
    }} />}
    {adjusting && businessId && <StockAdjustment businessId={businessId} item={adjusting}
      hasMovements={movements.some((row) => row.itemId === adjusting.id)} onClose={() => setAdjusting(undefined)} />}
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
          <label>SKU<input name="sku" maxLength={60} defaultValue={item?.sku ?? ""} /></label>
          <label>HSN/SAC<input name="hsnSac" maxLength={8} pattern="[0-9]{4,8}" inputMode="numeric" defaultValue={item?.hsnSac} placeholder="Optional" /></label>
          <label>Unit<select name="unit" defaultValue={item?.unit ?? "NOS"}>
            {invoiceUnits.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
          </select></label>
          <label>Base price (₹)<input name="basePrice" type="number" min="0" max="999999999999.99" step="0.01" inputMode="decimal"
            defaultValue={item ? rupees(item.basePricePaise).replace(/[₹,]/g, "") : undefined} required /></label>
          <label>Purchase price (₹)<input name="purchasePrice" type="number" min="0" step=".01"
            defaultValue={item?.purchasePricePaise != null ? decimalPrice(item.purchasePricePaise) : undefined} placeholder="Use base price" /></label>
          <label>Selling price (₹)<input name="sellingPrice" type="number" min="0" step=".01"
            defaultValue={item?.sellingPricePaise != null ? decimalPrice(item.sellingPricePaise) : undefined} placeholder="Use base price" /></label>
          <label>Target margin (%)<input name="targetMargin" type="number" min="0" max="100" step=".01"
            defaultValue={item?.targetMarginBps != null ? item.targetMarginBps / 100 : undefined} /></label>
          <label className="checkbox"><input name="trackInventory" type="checkbox" defaultChecked={item?.trackInventory ?? true} /> Track stock</label>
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
