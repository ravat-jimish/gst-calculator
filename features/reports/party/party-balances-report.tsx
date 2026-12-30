"use client";

import { useState } from "react";
import {
  formatInvoiceAmount,
  invoiceDefaults,
  invoiceDisplayDate,
} from "@/features/invoices/domain/invoice";
import { todayInIndia } from "@/lib/period";
import { documentName } from "@/lib/document-name";
import { ReportActions } from "../report-actions";
import { downloadReportCsv } from "../csv-export";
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
  const groups = new Map<
    string,
    {
      party: string;
      currency: ActivityRow["currency"];
      opening: bigint;
      movement: bigint;
    }
  >();
  function add(rows: ActivityRow[], multiplier: bigint) {
    for (const row of rows) {
      if (row.type !== direction || row.date > asOf) continue;
      const key = JSON.stringify([row.partyKey, row.currency]);
      const group = groups.get(key) ?? {
        party: row.party,
        currency: row.currency,
        opening: 0n,
        movement: 0n,
      };
      if (row.date < from) group.opening += row.amount * multiplier;
      else group.movement += row.amount * multiplier;
      groups.set(key, group);
    }
  }
  if (from <= asOf) {
    add(invoices, direction === "SALE" ? 1n : -1n);
    add(payments, direction === "SALE" ? -1n : 1n);
  }
  const rows = [...groups]
    .filter(
      ([, group]) =>
        group.party.toLowerCase().includes(search.trim().toLowerCase()) &&
        (includeZero ||
          group.opening !== 0n ||
          group.opening + group.movement !== 0n),
    )
    .sort(
      ([, a], [, b]) =>
        a.party.localeCompare(b.party) || a.currency.localeCompare(b.currency),
    );
  const totals = new Map<
    ActivityRow["currency"],
    { opening: bigint; closing: bigint }
  >();
  for (const [, row] of rows) {
    const sum = totals.get(row.currency) ?? { opening: 0n, closing: 0n };
    sum.opening += row.opening;
    sum.closing += row.opening + row.movement;
    totals.set(row.currency, sum);
  }
  const format = (value: bigint, currency: ActivityRow["currency"]) =>
    formatInvoiceAmount(value < 0n ? -value : value, {
      ...invoiceDefaults,
      currency,
    }) + (value < 0n ? " Cr." : value > 0n ? " Dr." : "");
  const period = invoiceDisplayDate(from) + " to " + invoiceDisplayDate(asOf);
  const title = "Opening & closing balances";
  const filename = documentName(
    businessName,
    direction === "SALE" ? "CUSTOMER-BALANCES" : "SUPPLIER-BALANCES",
    from,
    asOf,
  );
  return (
    <section className="panel stack financial-report" id="party-balances">
      <div className="section-heading">
        <h2>{title}</h2>
        <ReportActions
          id="party-balances"
          title={title}
          filename={filename}
          onDownloadCsv={() =>
            downloadReportCsv(filename + ".csv", [
              [
                "Party",
                "Currency",
                "Opening balance",
                "Period movement",
                "Closing balance",
              ],
              ...rows.map(([, row]) => [
                row.party,
                row.currency,
                format(row.opening, row.currency),
                format(row.movement, row.currency),
                format(row.opening + row.movement, row.currency),
              ]),
            ])
          }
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
