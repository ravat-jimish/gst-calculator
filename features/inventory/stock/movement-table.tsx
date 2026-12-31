"use client";

import { LedgerLink, useLedger } from "@/app/ledger-context";
import { invoiceDetailUrl } from "@/lib/views";
import { quantityText, type Movement } from "./stock-calculations";

export const defaultMovementFilters = {
  itemId: "",
  kind: "",
  from: "",
  to: "",
};

export function MovementTable({
  businessId,
  movements,
  query,
  movementFilters,
}: {
  businessId?: string;
  movements: Movement[];
  query: string;
  movementFilters: typeof defaultMovementFilters;
}) {
  const { items, invoices, businesses } = useLedger();
  const filtersActive = Object.values(movementFilters).some(Boolean);
  const invalidDateRange = Boolean(
    movementFilters.from &&
    movementFilters.to &&
    movementFilters.from > movementFilters.to,
  );
  const visibleMovements = movements
    .filter((row) => {
      if (
        (movementFilters.itemId && row.itemId !== movementFilters.itemId) ||
        (movementFilters.kind && row.kind !== movementFilters.kind) ||
        (movementFilters.from && row.date < movementFilters.from) ||
        (movementFilters.to && row.date > movementFilters.to)
      )
        return false;
      const item = items.get(row.itemId);
      const invoice = row.invoiceId ? invoices.get(row.invoiceId) : undefined;
      return (
        [
          item?.name,
          item?.sku,
          item?.hsnSac,
          row.reason,
          invoice?.draft.number,
        ].some((value) => value?.toLowerCase().includes(query)) || !query
      );
    })
    .sort((a, b) => (a.sequence > b.sequence ? -1 : 1));
  const businessName = businessId
    ? businesses.get(businessId)?.name
    : undefined;
  return (
    <section className="inventory-movements stack">
      <header className="builder-heading">
        <h2>Stock movements</h2>
        {businessName && <p>{businessName}</p>}
      </header>
      {visibleMovements.length ? (
        <div
          className="invoice-table-scroll inventory-movement-scroll"
          role="region"
          aria-label="Stock movements"
          tabIndex={0}
        >
          <table className="invoice-table inventory-movement-table">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Item</th>
                <th scope="col">Movement</th>
                <th scope="col" className="movement-quantity">
                  Quantity
                </th>
                <th scope="col">Reference</th>
              </tr>
            </thead>
            <tbody>
              {visibleMovements.map((row) => {
                const item = items.get(row.itemId);
                const invoice = row.invoiceId
                  ? invoices.get(row.invoiceId)
                  : undefined;
                return (
                  <tr key={row.id}>
                    <td>
                      <time dateTime={row.date}>{row.date}</time>
                    </td>
                    <th scope="row">{item?.name}</th>
                    <td>{row.kind}</td>
                    <td className="movement-quantity">
                      {row.quantityMilli > 0n ? "+" : ""}
                      {quantityText(row.quantityMilli)} {item?.unit}
                    </td>
                    <td>
                      {invoice ? (
                        <LedgerLink href={invoiceDetailUrl(invoice.id, true)}>
                          {invoice.draft.number}
                        </LedgerLink>
                      ) : (
                        row.reason
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="panel muted" role="status">
          {invalidDateRange
            ? "Choose an end date on or after the start date."
            : query || filtersActive
              ? "No movements match your search or filters."
              : "No stock movements for this business."}
        </p>
      )}
    </section>
  );
}
