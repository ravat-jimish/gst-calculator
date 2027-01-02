"use client";

import { useMemo, useState } from "react";
import { LedgerLink } from "@/app/ledger-context";
import {
  invoiceDefaults,
  formatInvoiceAmount,
  invoiceDisplayDate,
  type InvoiceCurrency,
} from "@/features/invoices/domain/invoice";
import { invoiceDetailUrl } from "@/lib/views";
import { ReportActions } from "../report-actions";
import {
  activityPeriod,
  activityTimeline,
  type ActivityRow,
} from "./activity-data";

const monthLabel = new Intl.DateTimeFormat("en-IN", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const kinds = ["SALE", "PURCHASE"] as const;
type Direction = (typeof kinds)[number];

export function ActivityReport({
  kind,
  rows,
  businessName,
  start,
  end,
}: {
  kind: "invoices" | "cash";
  rows: ActivityRow[];
  businessName: string;
  start: string;
  end: string;
}) {
  const cash = kind === "cash";
  const id = cash ? "cash-activity-report" : "invoice-activity-report";
  const detailsId = id + "-details";
  const title = cash ? "Cash in vs cash out" : "Sales vs purchases";
  const labels = cash
    ? { SALE: "Cash in", PURCHASE: "Cash out" }
    : { SALE: "Sales", PURCHASE: "Purchases" };
  const [from, setFrom] = useState(start);
  const [to, setTo] = useState(end);
  const [grouping, setGrouping] = useState<"month" | "week">("month");
  const [currency, setCurrency] = useState<InvoiceCurrency | "">("");
  const [party, setParty] = useState("");
  const [search, setSearch] = useState("");
  const [direction, setDirection] = useState<Direction | "">("");
  const [showAllPeriods, setShowAllPeriods] = useState(false);
  const [selectedPeriod, setSelectedPeriod] = useState("");

  const dateRows = useMemo(
    () => rows.filter((row) => row.date >= from && row.date <= to),
    [rows, from, to],
  );
  const currencies = [...new Set(dateRows.map((row) => row.currency))].sort();
  const selectedCurrency = currencies.includes(currency as InvoiceCurrency)
    ? (currency as InvoiceCurrency)
    : (currencies[0] ?? "INR");
  const currencyRows = dateRows.filter(
    (row) => row.currency === selectedCurrency,
  );
  const parties = [
    ...new Map(currencyRows.map((row) => [row.partyKey, row.party])),
  ].sort((a, b) => a[1].localeCompare(b[1]));
  const selectedParty = parties.some(([key]) => key === party) ? party : "";
  const term = search.trim().toLowerCase();
  const partyName = parties.find(([key]) => key === selectedParty)?.[1];
  const filterNotes = [
    partyName,
    term ? "Search “" + search.trim() + "”" : "",
  ].filter((value): value is string => Boolean(value));
  const matched = currencyRows.filter(
    (row) =>
      (!selectedParty || selectedParty === row.partyKey) &&
      (!term ||
        [
          row.party,
          row.reference,
          row.standalone ?? "",
          ...row.invoices.map((invoice) => invoice.number),
        ].some((value) => value.toLowerCase().includes(term))),
  );
  const timeline = activityTimeline(matched, from, to, grouping);
  const chart = timeline.filter(
    ([, value]) => value.SALE !== 0n || value.PURCHASE !== 0n,
  );
  const max = chart.reduce(
    (largest, [, value]) =>
      kinds.reduce(
        (current, type) => (value[type] > current ? value[type] : current),
        largest,
      ),
    0n,
  );
  const totals = matched.reduce(
    (sum, row) => {
      sum[row.type] += row.amount;
      return sum;
    },
    { SALE: 0n, PURCHASE: 0n },
  );
  const visible = matched
    .filter(
      (row) =>
        (!direction || row.type === direction) &&
        (!selectedPeriod ||
          activityPeriod(row.date, grouping) === selectedPeriod),
    )
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  const total = visible.reduce((sum, row) => sum + row.amount, 0n);
  const amount = (value: bigint) =>
    (value < 0n ? "−" : "") +
    formatInvoiceAmount(value < 0n ? -value : value, {
      ...invoiceDefaults,
      currency: selectedCurrency,
    });
  function periodName(value: string) {
    return grouping === "week"
      ? "Week of " + invoiceDisplayDate(value)
      : monthLabel.format(new Date(value + "T00:00:00Z"));
  }
  function drill(type: Direction | "", period = "") {
    setDirection(type);
    setSelectedPeriod(period);
    document.getElementById(detailsId)?.focus();
  }

  return (
    <section className="panel stack financial-report" id={id}>
      <div className="section-heading">
        <h2>{title}</h2>
        <ReportActions
          featureKey={cash ? "reports.cash_flow" : "reports.sales_purchases"}
          filters={{
            from,
            to,
            grouping,
            currency: selectedCurrency,
            party: selectedParty,
            search,
            direction,
            selectedPeriod,
          }}
          title={title}
          summary={[
            businessName,
            invoiceDisplayDate(from) + " to " + invoiceDisplayDate(to),
            ...filterNotes,
            labels.SALE + ": " + amount(totals.SALE),
            labels.PURCHASE + ": " + amount(totals.PURCHASE),
            ...(direction
              ? [
                  labels[direction] +
                    (selectedPeriod ? " · " + periodName(selectedPeriod) : "") +
                    ": " +
                    amount(total),
                ]
              : []),
          ]}
        />
      </div>
      <p className="report-context">
        {[
          businessName,
          invoiceDisplayDate(from) + " to " + invoiceDisplayDate(to),
          selectedCurrency,
          ...filterNotes,
        ].join(" · ")}
      </p>
      <p className="muted">
        {cash
          ? "By payment date, including standalone entries and invoice allocations."
          : "By invoice date. Totals include GST where charged."}
      </p>
      <div className="financial-filters financial-controls">
        <label>
          From
          <input
            type="date"
            value={from}
            max={to}
            onChange={(e) => {
              if (e.target.value) {
                setFrom(e.target.value);
                setSelectedPeriod("");
              }
            }}
          />
        </label>
        <label>
          To
          <input
            type="date"
            value={to}
            min={from}
            onChange={(e) => {
              if (e.target.value) {
                setTo(e.target.value);
                setSelectedPeriod("");
              }
            }}
          />
        </label>
        <label>
          Group by
          <select
            value={grouping}
            onChange={(e) => {
              setGrouping(e.target.value === "week" ? "week" : "month");
              setSelectedPeriod("");
            }}
          >
            <option value="month">Month</option>
            <option value="week">Week</option>
          </select>
        </label>
        <label>
          Party
          <select
            value={selectedParty}
            onChange={(e) => {
              setParty(e.target.value);
              setSelectedPeriod("");
            }}
          >
            <option value="">All parties</option>
            {parties.map(([key, name]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Currency
          <select
            value={selectedCurrency}
            onChange={(e) => {
              setCurrency(e.target.value as InvoiceCurrency);
              setSelectedPeriod("");
            }}
          >
            {(currencies.length ? currencies : ["INR"]).map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label>
          {cash ? "Search payments" : "Search invoices"}
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setSelectedPeriod("");
            }}
          />
        </label>
      </div>
      <div className="activity-totals">
        {kinds.map((type) => (
          <button
            key={type}
            type="button"
            className="secondary"
            aria-pressed={direction === type && !selectedPeriod}
            onClick={() => drill(type)}
          >
            {labels[type]} <strong>{amount(totals[type])}</strong>
          </button>
        ))}
        {cash && (
          <p>
            Net cash flow{" "}
            <strong>{amount(totals.SALE - totals.PURCHASE)}</strong>
          </p>
        )}
      </div>
      {chart.length > 0 && (
        <div className="activity-chart" aria-label={title + " by " + grouping}>
          {(showAllPeriods ? chart : chart.slice(-6)).map(([period, value]) => (
            <div key={period} className="activity-period">
              <strong>{periodName(period)}</strong>
              {kinds.map((type) => (
                <button
                  className="secondary"
                  key={type}
                  type="button"
                  aria-pressed={selectedPeriod === period && direction === type}
                  onClick={() => drill(type, period)}
                >
                  <span>{labels[type]}</span>
                  <span className="ageing-track" aria-hidden="true">
                    <span
                      className={
                        type === "PURCHASE" ? "activity-out" : undefined
                      }
                      style={{
                        width: max
                          ? Number((value[type] * 1000n) / max) / 10 + "%"
                          : "0%",
                      }}
                    />
                  </span>
                  <strong>{amount(value[type])}</strong>
                </button>
              ))}
            </div>
          ))}
          {chart.length > 6 && (
            <button
              type="button"
              className="secondary financial-controls activity-chart-toggle"
              onClick={() => setShowAllPeriods((open) => !open)}
            >
              {showAllPeriods
                ? "Show latest 6 periods"
                : "Show all chart periods"}
            </button>
          )}
        </div>
      )}
      <div className="section-heading">
        <h3 id={detailsId} className="report-drill-heading" tabIndex={-1}>
          {direction ? labels[direction] : cash ? "Payments" : "Invoices"}
          {selectedPeriod ? " · " + periodName(selectedPeriod) : ""} ·{" "}
          {visible.length} · {amount(total)}
        </h3>
        {(direction || selectedPeriod) && (
          <button
            type="button"
            className="secondary financial-controls"
            onClick={() => drill("")}
          >
            Show all
          </button>
        )}
      </div>
      {visible.length ? (
        <div className="invoice-table-scroll">
          <table className="builder-table financial-table activity-table">
            <thead>
              <tr>
                {(cash
                  ? [
                      "Payment date",
                      "Direction",
                      "Party",
                      "Reference",
                      "Invoices or entry",
                      "Amount",
                    ]
                  : [
                      "Invoice date",
                      "Type",
                      "Party",
                      "Invoice",
                      "Taxable",
                      "GST",
                      "Total",
                    ]
                ).map((label) => (
                  <th key={label} scope="col">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr key={row.id}>
                  <td>{invoiceDisplayDate(row.date)}</td>
                  <td>{labels[row.type]}</td>
                  <td>{row.party}</td>
                  {cash && <td>{row.reference || "–"}</td>}
                  <td>
                    {row.standalone}
                    {row.invoices.map((invoice) => (
                      <span key={invoice.id}>
                        <LedgerLink href={invoiceDetailUrl(invoice.id)}>
                          {invoice.number}
                        </LedgerLink>
                        {row.invoices.length > 1 &&
                          invoice.allocated !== undefined && (
                            <> · {amount(invoice.allocated)}</>
                          )}
                      </span>
                    ))}
                  </td>
                  {!cash && (
                    <>
                      <td>
                        {row.taxable === undefined ? "–" : amount(row.taxable)}
                      </td>
                      <td>{row.gst === undefined ? "–" : amount(row.gst)}</td>
                    </>
                  )}
                  <td>{amount(row.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>
          {from > to
            ? "Choose an end date on or after the start date."
            : "No records match these filters."}
        </p>
      )}
    </section>
  );
}
