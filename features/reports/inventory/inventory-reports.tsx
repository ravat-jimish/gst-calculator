"use client";

import { inventoryData } from "./inventory-data";
import { useState } from "react";
import { rupees } from "@/lib/gst";
import { lastDayOfPeriod } from "@/lib/document-name";
import { invoiceDisplayDate } from "@/features/invoices/domain/invoice";
import { quantityText } from "@/features/inventory/stock/stock-calculations";
import type { Receivables } from "@/features/payments/receivables";
import { useLedger } from "@/app/ledger-context";

import { ReportActions, ReportComparison } from "../report-actions";

export function InventoryReports({
  businessId,
  businessName,
  start,
  end,
  receivables,
}: {
  businessName: string;
  businessId: string;
  start: string;
  end: string;
  receivables: Receivables;
}) {
  const [itemId, setItemId] = useState("");
  const [view, setView] = useState("all");
  const [party, setParty] = useState("");
  const { invoices, items, stockMovements } = useLedger();
  const {
    partyNames,
    rows,
    revenue,
    purchasesTotal,
    knownCost,
    cost,
    margin,
    paid,
    outstanding,
    knownValuation,
    stockValue,
  } = inventoryData(
    businessId,
    start,
    end,
    receivables,
    [...invoices.values()],
    [...items.values()],
    [...stockMovements.values()],
    itemId,
    view,
    party,
  );
  const lastDay = lastDayOfPeriod(end);
  const item = items.get(itemId);
  const reportScope = [
    businessName,
    invoiceDisplayDate(start) + " to " + invoiceDisplayDate(lastDay),
    view === "SALE"
      ? "Sales"
      : view === "PURCHASE"
        ? "Purchases"
        : "Sales and purchases",
    item?.name,
    party,
  ].filter((value): value is string => Boolean(value));

  return (
    <section
      className="panel stack inventory-report financial-report"
      id="inventory-margin-report"
    >
      <div className="section-heading">
        <h2>Inventory and margins</h2>
        <ReportActions
          featureKey="reports.inventory"
          filters={{ from: start, to: lastDay, itemId, view, party }}
          title="Inventory and margins"
          summary={[
            ...reportScope,
            "Item sales: " + rupees(revenue),
            "Item purchases: " + rupees(purchasesTotal),
            "Current stock value: " +
              (knownValuation ? rupees(stockValue) : "Incomplete cost data"),
          ]}
        />
      </div>
      <ReportComparison
        rows={[
          { label: "Item sales", value: revenue, formatted: rupees(revenue) },
          {
            label: "Item purchases",
            value: purchasesTotal,
            formatted: rupees(purchasesTotal),
          },
        ]}
      />
      <p className="report-context">{reportScope.join(" · ")}</p>
      <div
        className="invoice-entry-fields report-filters financial-controls"
        role="group"
        aria-label="Inventory report filters"
      >
        <label>
          Invoice type
          <select
            value={view}
            onChange={(event) => {
              setView(event.target.value);
              setParty("");
            }}
          >
            <option value="all">Sales and purchases</option>
            <option value="SALE">Sales</option>
            <option value="PURCHASE">Purchases</option>
          </select>
        </label>
        <label>
          Item
          <select value={itemId} onChange={(e) => setItemId(e.target.value)}>
            <option value="">All items</option>
            {[...items.values()]
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                  {item.sku ? ` · ${item.sku}` : ""}
                </option>
              ))}
          </select>
        </label>
        <label>
          Customer or supplier
          <select value={party} onChange={(e) => setParty(e.target.value)}>
            <option value="">All parties</option>
            {partyNames.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
      </div>
      <p className="muted report-scope">
        INR lines before GST. Current stock value covers all movements through
        today.
      </p>
      <dl className="report-figures">
        <div>
          <dt>Item sales</dt>
          <dd>{rupees(revenue)}</dd>
        </div>
        <div>
          <dt>Item purchases</dt>
          <dd>{rupees(purchasesTotal)}</dd>
        </div>
        <div>
          <dt>Cost of goods sold</dt>
          <dd>{knownCost ? rupees(cost) : "Incomplete cost data"}</dd>
        </div>
        <div className="report-figure-emphasis">
          <dt>Gross profit</dt>
          <dd>
            {knownCost
              ? revenue >= cost
                ? rupees(revenue - cost)
                : `−${rupees(cost - revenue)}`
              : "—"}
          </dd>
        </div>
        <div className="report-figure-emphasis">
          <dt>Gross margin</dt>
          <dd>{margin === null ? "—" : `${(margin / 100).toFixed(2)}%`}</dd>
        </div>
        <div>
          <dt>Current stock value</dt>
          <dd>
            {knownValuation ? rupees(stockValue) : "Incomplete cost data"}
          </dd>
        </div>
        {!itemId && view !== "all" && (
          <>
            <div>
              <dt>
                {view === "SALE"
                  ? "Payments received on listed invoices"
                  : "Payments made on listed invoices"}
              </dt>
              <dd>{rupees(paid)}</dd>
            </div>
            <div>
              <dt>
                {view === "SALE"
                  ? "Outstanding to receive"
                  : "Outstanding to pay"}
              </dt>
              <dd>{rupees(outstanding)}</dd>
            </div>
          </>
        )}
      </dl>
      {rows.length ? (
        <section
          className="report-price-history"
          aria-labelledby="report-price-history-title"
        >
          <h3 id="report-price-history-title">Item price history</h3>
          <ul className="invoice-records report-price-cards">
            {rows.map(({ record, line, quantity, price, amount }) => (
              <li className="report-price-card" key={`${record.id}:${line.id}`}>
                <div className="report-price-heading">
                  <div>
                    <h4>{line.description || record.draft.number}</h4>
                    <p>{record.draft.client.name || "—"}</p>
                  </div>
                  <strong>{rupees(amount)}</strong>
                </div>
                <p className="report-price-reference">
                  {record.draft.number} ·{" "}
                  <time dateTime={record.draft.date}>{record.draft.date}</time>
                </p>
                <dl>
                  <div>
                    <dt>Quantity</dt>
                    <dd>
                      {quantityText(quantity)} {line.unit}
                    </dd>
                  </div>
                  <div>
                    <dt>Unit price</dt>
                    <dd>{rupees(price)}</dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>
          <div
            className="inventory-report-scroll"
            role="region"
            aria-labelledby="report-price-history-title"
            tabIndex={0}
          >
            <table className="invoice-table report-price-table">
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Invoice</th>
                  <th scope="col">Item</th>
                  <th scope="col">Customer or supplier</th>
                  <th scope="col">Quantity</th>
                  <th scope="col">Unit price</th>
                  <th scope="col">Line amount</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ record, line, quantity, price, amount }) => (
                  <tr key={`${record.id}:${line.id}`}>
                    <td>{record.draft.date}</td>
                    <th scope="row">{record.draft.number}</th>
                    <td>{line.description}</td>
                    <td>{record.draft.client.name || "—"}</td>
                    <td>
                      {quantityText(quantity)} {line.unit}
                    </td>
                    <td>{rupees(price)}</td>
                    <td>{rupees(amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <p className="muted" role="status">
          No invoice items match the selected period and filters.
        </p>
      )}
    </section>
  );
}
