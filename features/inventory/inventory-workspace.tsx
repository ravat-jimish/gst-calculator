"use client";

import { Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { invoiceUnits } from "@/features/invoices/domain/invoice";
import type { CatalogItem } from "@/features/inventory/items/item-data";
import {
  ItemEditor,
  type ItemDialog,
} from "@/features/inventory/items/item-editor";
import {
  ItemList,
  defaultItemFilters,
  unitLabel,
} from "@/features/inventory/items/item-list";
import { permits } from "@/features/business-team/permissions";
import { useLedger } from "@/app/ledger-context";
import { useToast } from "@/app/toast";
import { BarcodeDesigner } from "@/features/inventory/barcodes/barcode-designer";
import { StockAdjustment } from "@/features/inventory/stock/stock-adjustment";
import {
  MovementTable,
  defaultMovementFilters,
} from "@/features/inventory/stock/movement-table";
import {
  ListDateRange,
  ListFilterPanel,
  ListFilterSummary,
  ListFilterToggle,
  ListSearch,
  listDateRangeLabel,
} from "@/app/list-controls";

export function InventoryWorkspace({ businessId }: { businessId?: string }) {
  const { businesses, items, commit, stockMovements, access } = useLedger();
  const allowed = (key: string) =>
    !businessId || !access[businessId] || permits(access[businessId], key);
  const [selectedTab, setTab] = useState<"items" | "movements" | "barcodes">(
    "items",
  );
  const tabAllowed = (value: "items" | "movements" | "barcodes") =>
    allowed(
      value === "items"
        ? "inventory.items.view"
        : value === "movements"
          ? "inventory.movements.view"
          : "barcode.view",
    );
  const tab = tabAllowed(selectedTab)
    ? selectedTab
    : ((["items", "movements", "barcodes"] as const).find(tabAllowed) ??
      "items");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [adjusting, setAdjusting] = useState<CatalogItem>();
  const [itemFilters, setItemFilters] = useState(defaultItemFilters);
  const [movementFilters, setMovementFilters] = useState(
    defaultMovementFilters,
  );
  const movements = useMemo(
    () =>
      [...stockMovements.values()].filter(
        (row) => row.businessId === businessId,
      ),
    [stockMovements, businessId],
  );
  const [dialog, setDialog] = useState<ItemDialog>();
  const [searches, setSearches] = useState({ items: "", movements: "" });
  const search = tab === "barcodes" ? "" : searches[tab];
  const toast = useToast();

  const query = search.trim().toLowerCase();
  const movementKinds = [...new Set(movements.map((row) => row.kind))].sort();
  const movementItemIds = new Set(movements.map((row) => row.itemId));
  const catalog = useMemo(
    () => [...items.values()].sort((a, b) => a.name.localeCompare(b.name)),
    [items],
  );
  const itemUnits = new Set(catalog.map((item) => item.unit));
  const stockLabels: Record<string, string> = {
    in: "In stock",
    out: "Out of stock",
    low: "Low stock",
    untracked: "Stock tracking off",
  };
  const movementItem = items.get(movementFilters.itemId);
  const { from, to } = movementFilters;
  return (
    <>
      <header className="builder-heading item-catalog-heading">
        <h1>Inventory</h1>
        {tab !== "barcodes" && (
          <ListSearch
            className="item-catalog-search"
            label={tab === "movements" ? "Search movements" : "Search items"}
            placeholder={
              tab === "movements"
                ? "Item or reference"
                : "Name, SKU, or HSN/SAC"
            }
            value={search}
            onChange={(value) =>
              setSearches((current) => ({ ...current, [tab]: value }))
            }
          />
        )}
        {tab !== "barcodes" && (
          <div className="payment-heading-actions inventory-heading-actions">
            <ListFilterToggle
              id="inventory-filters"
              open={filtersOpen}
              label="Inventory filters"
              onToggle={() => setFiltersOpen(!filtersOpen)}
            />
            {allowed("inventory.items.create") && (
              <button
                type="button"
                className="button-with-icon"
                onClick={() => setDialog({ mode: "add" })}
              >
                <Plus aria-hidden /> Add item
              </button>
            )}
          </div>
        )}
      </header>
      <div
        className="invoice-list-actions inventory-tabs"
        role="group"
        aria-label="Inventory view"
      >
        <button
          type="button"
          className="secondary"
          aria-pressed={tab === "items"}
          disabled={!tabAllowed("items")}
          onClick={() => setTab("items")}
        >
          Items
        </button>
        <button
          type="button"
          className="secondary"
          aria-pressed={tab === "movements"}
          disabled={!allowed("inventory.movements.view")}
          onClick={() => setTab("movements")}
        >
          Movements
        </button>
        <button
          type="button"
          className="secondary"
          aria-pressed={tab === "barcodes"}
          disabled={!allowed("barcode.view")}
          onClick={() => setTab("barcodes")}
        >
          Barcodes
        </button>
      </div>
      {tab === "barcodes" ? (
        <BarcodeDesigner
          businessName={
            businessId ? (businesses.get(businessId)?.name ?? "") : ""
          }
        />
      ) : (
        <>
          <ListFilterSummary
            label={
              tab === "items"
                ? "Current item filters"
                : "Current movement filters"
            }
            onReset={() => {
              if (tab === "items") setItemFilters(defaultItemFilters);
              else setMovementFilters(defaultMovementFilters);
              setSearches((current) => ({ ...current, [tab]: "" }));
            }}
          >
            {tab === "items" ? (
              <>
                <span>
                  {stockLabels[itemFilters.stock] ?? "All stock statuses"}
                </span>
                <span>
                  {itemFilters.unit ? unitLabel(itemFilters.unit) : "All units"}
                </span>
              </>
            ) : (
              <>
                <span>
                  {movementItem
                    ? movementItem.name +
                      (movementItem.sku ? " · " + movementItem.sku : "")
                    : "All items"}
                </span>
                <span>{movementFilters.kind || "All movement types"}</span>
                {(from || to) && <span>{listDateRangeLabel(from, to)}</span>}
              </>
            )}
          </ListFilterSummary>
          <ListFilterPanel
            id="inventory-filters"
            open={filtersOpen}
            label={tab === "items" ? "Item filters" : "Movement filters"}
          >
            {tab === "items" ? (
              <>
                <label>
                  Stock status
                  <select
                    value={itemFilters.stock}
                    onChange={(e) =>
                      setItemFilters({ ...itemFilters, stock: e.target.value })
                    }
                  >
                    <option value="">All stock statuses</option>
                    {businessId && (
                      <>
                        <option value="in">In stock</option>
                        <option value="out">Out of stock</option>
                        <option value="low">Low stock</option>
                      </>
                    )}
                    <option value="untracked">Stock tracking off</option>
                  </select>
                </label>
                <label>
                  Unit
                  <select
                    value={itemFilters.unit}
                    onChange={(e) =>
                      setItemFilters({ ...itemFilters, unit: e.target.value })
                    }
                  >
                    <option value="">All units</option>
                    {invoiceUnits
                      .filter(([unit]) => itemUnits.has(unit))
                      .map(([unit, name]) => (
                        <option key={unit} value={unit}>
                          {name}
                        </option>
                      ))}
                  </select>
                </label>
              </>
            ) : (
              <>
                <label>
                  Item
                  <select
                    value={movementFilters.itemId}
                    onChange={(e) =>
                      setMovementFilters({
                        ...movementFilters,
                        itemId: e.target.value,
                      })
                    }
                  >
                    <option value="">All items</option>
                    {catalog
                      .filter((item) => movementItemIds.has(item.id))
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                          {item.sku ? " · " + item.sku : ""}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Movement type
                  <select
                    value={movementFilters.kind}
                    onChange={(e) =>
                      setMovementFilters({
                        ...movementFilters,
                        kind: e.target.value,
                      })
                    }
                  >
                    <option value="">All movement types</option>
                    {movementKinds.map((kind) => (
                      <option key={kind}>{kind}</option>
                    ))}
                  </select>
                </label>
                <ListDateRange
                  label="Movement date"
                  from={from}
                  to={to}
                  onFrom={(value) =>
                    setMovementFilters({ ...movementFilters, from: value })
                  }
                  onTo={(value) =>
                    setMovementFilters({ ...movementFilters, to: value })
                  }
                />
              </>
            )}
          </ListFilterPanel>
          {tab === "movements" ? (
            <MovementTable
              businessId={businessId}
              movements={movements}
              query={query}
              movementFilters={movementFilters}
            />
          ) : (
            <ItemList
              businessId={businessId}
              movements={movements}
              catalog={catalog}
              query={query}
              itemFilters={itemFilters}
              onEdit={(value) => {
                if (
                  allowed(
                    value.mode === "delete"
                      ? "inventory.items.delete"
                      : "inventory.items.edit",
                  )
                )
                  setDialog(value);
              }}
              onAdjust={(value) => {
                if (
                  [
                    "adjust",
                    "opening.create",
                    "threshold.edit",
                    "damage.create",
                    "return_in",
                    "return_out",
                  ].some((action) => allowed("inventory.stock." + action))
                )
                  setAdjusting(value);
              }}
            />
          )}
        </>
      )}
      {dialog && (
        <ItemEditor
          dialog={dialog}
          onClose={() => setDialog(undefined)}
          onSaved={(item) => {
            commit({ kind: "item", value: item });
            toast(dialog.mode === "add" ? "Item added." : "Item updated.");
          }}
          onDeleted={(id) => {
            commit({ kind: "delete-item", id });
            toast("Item deleted.");
          }}
        />
      )}
      {adjusting && businessId && (
        <StockAdjustment
          businessId={businessId}
          item={adjusting}
          hasMovements={movements.some((row) => row.itemId === adjusting.id)}
          onClose={() => setAdjusting(undefined)}
        />
      )}
    </>
  );
}
