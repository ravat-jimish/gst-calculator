"use client";

import { partyBalances } from "./party-balances";
import { useState } from "react";
import { invoiceDisplayDate } from "@/features/invoices/domain/invoice";
import { todayInIndia } from "@/lib/period";
import { ReportActions } from "../report-actions";
import type { ActivityRow } from "../activity/activity-data";

export function PartyBalancesReport({
  invoices,
  payments,
  businessName,
  start,
  end,
}: {
  invoices: ActivityRow[];
  payments: ActivityRow[];
  businessName: string;
  start: string;
  end: string;
}) {
  const [direction, setDirection] = useState<"SALE" | "PURCHASE">("SALE");
  const [from, setFrom] = useState(start);
  const [asOf, setAsOf] = useState(end < todayInIndia() ? end : todayInIndia());
  const [search, setSearch] = useState("");
  const [includeZero, setIncludeZero] = useState(false);
  const { rows, totals, format } = partyBalances(
    invoices,
    payments,
    direction,
    from,
    asOf,
    search,
    includeZero,
  );
  const period = invoiceDisplayDate(from) + " to " + invoiceDisplayDate(asOf);
  const title = "Opening & closing balances";
  return (
    <section className="panel stack financial-report" id="party-balances">
      <div className="section-heading">
        <h2>{title}</h2>
        <ReportActions
          featureKey="reports.balances"
          csv
          filters={{
            from,
            to: asOf,
            direction,
            search,
            includeZero: String(includeZero),
          }}
          title={title}
          summary={[
            businessName,
            period,
            ...[...totals].map(
              ([code, value]) =>
                code + " closing balance: " + format(value.closing, code),
            ),
          ]}
        />
      </div>
      <p>
        {businessName} · {period} ·{" "}
        {direction === "SALE" ? "Customers" : "Suppliers"}
      </p>
      <p className="muted">
        Opening balances are calculated from invoices and payments recorded
        before the start date.
      </p>
      <div className="financial-filters financial-controls">
        <label>
          Party type
          <select
            value={direction}
            onChange={(event) =>
              setDirection(event.target.value === "SALE" ? "SALE" : "PURCHASE")
            }
          >
            <option value="SALE">Customers</option>
            <option value="PURCHASE">Suppliers</option>
          </select>
        </label>
        <label>
          From
          <input
            type="date"
            value={from}
            max={asOf}
            onChange={(event) => {
              if (event.target.value) setFrom(event.target.value);
            }}
          />
        </label>
        <label>
          As of
          <input
            type="date"
            value={asOf}
            min={from}
            onChange={(event) => {
              if (event.target.value) setAsOf(event.target.value);
            }}
          />
        </label>
        <label>
          Party
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={includeZero}
            onChange={(event) => setIncludeZero(event.target.checked)}
          />{" "}
          Include zero balances
        </label>
      </div>
      {rows.length ? (
        <div className="invoice-table-scroll">
          <table className="builder-table financial-table">
            <thead>
              <tr>
                {[
                  "Party",
                  "Currency",
                  "Opening",
                  "Period movement",
                  "Closing",
                ].map((label) => (
                  <th key={label}>{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(([key, row]) => (
                <tr key={key}>
                  <td>{row.party}</td>
                  <td>{row.currency}</td>
                  <td>{format(row.opening, row.currency)}</td>
                  <td>{format(row.movement, row.currency)}</td>
                  <td>{format(row.opening + row.movement, row.currency)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              {[...totals].map(([code, value]) => (
                <tr key={code}>
                  <th>Total</th>
                  <td>{code}</td>
                  <td>{format(value.opening, code)}</td>
                  <td>{format(value.closing - value.opening, code)}</td>
                  <td>{format(value.closing, code)}</td>
                </tr>
              ))}
            </tfoot>
          </table>
        </div>
      ) : (
        <p>
          {from > asOf
            ? "Choose an as-of date on or after the start date."
            : "No recorded party balances match the filters."}
        </p>
      )}
    </section>
  );
}
