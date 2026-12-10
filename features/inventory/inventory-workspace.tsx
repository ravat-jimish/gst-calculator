"use client";

import { ListFilter, Plus, Search } from "lucide-react";
import { useState } from "react";
import { invoiceDisplayDate, invoiceUnits } from "@/features/invoices/domain/invoice";
import type { CatalogItem } from "@/features/inventory/items/item-data";
import { ItemEditor, type ItemDialog } from "@/features/inventory/items/item-editor";
import { ItemList, defaultItemFilters, unitLabel } from "@/features/inventory/items/item-list";
import { useLedger } from "@/app/ledger-context";
import { useToast } from "@/app/toast";
import { BarcodeDesigner } from "@/features/inventory/barcodes/barcode-designer";
import { StockAdjustment } from "@/features/inventory/stock/stock-adjustment";
import { MovementTable, defaultMovementFilters } from "@/features/inventory/stock/movement-table";

export function InventoryWorkspace({ businessId }: { businessId?: string }) {
  const { items, commit, stockMovements } = useLedger();
  const [tab, setTab] = useState<"items" | "movements" | "barcodes">("items");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [adjusting, setAdjusting] = useState<CatalogItem>();
  const [itemFilters, setItemFilters] = useState(defaultItemFilters);
  const [movementFilters, setMovementFilters] = useState(defaultMovementFilters);
  const movements = [...stockMovements.values()].filter((row) => row.businessId === businessId);
  const [dialog, setDialog] = useState<ItemDialog>();
  const [searches, setSearches] = useState({ items: "", movements: "" });
  const search = tab === "barcodes" ? "" : searches[tab];
  const toast = useToast();

  const query = search.trim().toLowerCase();
  const movementKinds = [...new Set(movements.map((row) => row.kind))].sort();
  const movementItemIds = new Set(movements.map((row) => row.itemId));
  const catalog = [...items.values()].sort((a, b) => a.name.localeCompare(b.name));
  const itemUnits = new Set(catalog.map((item) => item.unit));
  const stockLabels: Record<string, string> = { in: "In stock", out: "Out of stock", low: "Low stock", untracked: "Stock tracking off" };
  const movementItem = items.get(movementFilters.itemId);
  const { from, to } = movementFilters;
  const dateLabel = from && to ? `${invoiceDisplayDate(from)} – ${invoiceDisplayDate(to)}`
    : from ? `From ${invoiceDisplayDate(from)}` : to ? `Through ${invoiceDisplayDate(to)}` : null;
  return <>
    <header className="builder-heading item-catalog-heading">
      <h1>Inventory</h1>
      {tab !== "barcodes" && items.size > 0 && <label className="invoice-index-search item-catalog-search">
        <span className="visually-hidden">{tab === "movements" ? "Search movements" : "Search items"}</span>
        <Search aria-hidden />
        <input type="search"
        placeholder={tab === "movements" ? "Search by item or reference" : "Search by name, SKU, or HSN/SAC"} value={search} onChange={(event) => setSearches({ ...searches, [tab]: event.target.value })} />
      </label>}
      {tab !== "barcodes" && <div className="payment-heading-actions inventory-heading-actions">
        <button type="button" className="icon-button secondary" aria-label="Inventory filters" aria-expanded={filtersOpen}
          aria-controls="inventory-filters" onClick={() => setFiltersOpen(!filtersOpen)}><ListFilter aria-hidden /></button>
        <button type="button" className="button-with-icon" onClick={() => setDialog({ mode: "add" })}>
          <Plus aria-hidden /> Add item
        </button>
      </div>}
    </header>
    <div className="invoice-list-actions inventory-tabs" role="group" aria-label="Inventory view">
      <button type="button" className="secondary" aria-pressed={tab === "items"} onClick={() => setTab("items")}>Items</button>
      <button type="button" className="secondary" aria-pressed={tab === "movements"} onClick={() => setTab("movements")}>Movements</button>
      <button type="button" className="secondary" aria-pressed={tab === "barcodes"} onClick={() => setTab("barcodes")}>Barcodes</button>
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
    {tab === "movements" ? <MovementTable businessId={businessId} movements={movements} query={query}
      movementFilters={movementFilters} /> : <ItemList businessId={businessId} movements={movements} catalog={catalog} query={query}
      itemFilters={itemFilters} onEdit={setDialog} onAdjust={setAdjusting} />}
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
