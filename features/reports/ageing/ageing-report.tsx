"use client";

import { useMemo, useState } from "react";
import { LedgerLink } from "@/app/ledger-context";
import { todayInIndia } from "@/lib/period";
import { invoiceDetailUrl } from "@/lib/views";
import {
  formatInvoiceAmount,
  invoiceDefaults,
  invoiceDisplayDate,
  type InvoiceCurrency,
} from "@/features/invoices/domain/invoice";
import type { Receivables } from "@/features/payments/receivables";
import { ageBalances, ageingBuckets } from "./ageing";
import { ReportActions } from "../report-actions";

export function AgeingReport({
  data,
  businessName,
  type,
}: {
  data: Receivables;
  businessName: string;
  type: "SALE" | "PURCHASE";
}) {
  const [asOf, setAsOf] = useState(todayInIndia);
  const [party, setParty] = useState("");
  const [currency, setCurrency] = useState<InvoiceCurrency | "">("");
  const [status, setStatus] = useState("");
  const [bucket, setBucket] = useState("");
  const rows = useMemo(() => ageBalances(data, asOf, type), [data, asOf, type]);
  const currencies = [
    ...new Set(rows.map((row) => row.format?.currency ?? "INR")),
  ].sort();
  const selectedCurrency =
    currencies.find((value) => value === currency) ?? currencies[0] ?? "INR";
  const currencyRows = rows.filter(
    (row) => (row.format?.currency ?? "INR") === selectedCurrency,
  );
  const parties = [
    ...new Map(currencyRows.map((row) => [row.customerKey, row.customer])),
  ].sort((a, b) => a[1].localeCompare(b[1]));
  const selectedParty = parties.find(([key]) => key === party)?.[0] ?? "";
  const filtered = currencyRows.filter(
    (row) =>
      (!selectedParty || row.customerKey === selectedParty) &&
      (!status || (status === "unpaid" ? row.paid === 0n : row.paid > 0n)),
  );
  const visible = filtered.filter((row) => !bucket || row.bucket === bucket);
  const total = filtered.reduce((sum, row) => sum + row.balance, 0n);
  const partyBalances = new Map<
    string,
    { name: string; count: number; balance: bigint }
  >();
  for (const row of visible) {
    const previous = partyBalances.get(row.customerKey);
    partyBalances.set(row.customerKey, {
      name: row.customer,
      count: (previous?.count ?? 0) + 1,
      balance: (previous?.balance ?? 0n) + row.balance,
    });
  }
  const visibleTotal = visible.reduce((sum, row) => sum + row.balance, 0n);
  const amount = (value: bigint) =>
    formatInvoiceAmount(value, {
      ...invoiceDefaults,
      currency: selectedCurrency,
    });
  const partyName = parties.find(([key]) => key === selectedParty)?.[1];
  const statusLabel =
    status === "unpaid"
      ? "Unpaid"
      : status === "partial"
        ? "Partially paid"
        : "";
  const title = type === "SALE" ? "Receivables ageing" : "Payables ageing";
  function drillDown(next: string) {
    setBucket(next);
    document.getElementById("ageing-invoices")?.focus();
  }

  return (
    <section className="panel stack financial-report" id="ageing-report">
      <div className="section-heading">
        <h2>{title}</h2>
        <ReportActions
          featureKey={
            type === "SALE" ? "reports.receivables" : "reports.payables"
          }
          filters={{
            from: asOf,
            to: asOf,
            party: selectedParty,
            currency: selectedCurrency,
            status,
            bucket,
          }}
          title={title}
          summary={[
            businessName,
            "As of " + invoiceDisplayDate(asOf),
            ...[partyName, statusLabel].filter((value): value is string =>
              Boolean(value),
            ),
            (bucket || "Outstanding invoices") + ": " + amount(visibleTotal),
            visible.length + " invoices",
          ]}
        />
      </div>
      <p className="report-context">
        {[
          businessName,
          "As of " + invoiceDisplayDate(asOf),
          selectedCurrency,
          partyName,
          statusLabel,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <div className="financial-filters financial-controls">
        <label>
          As of
          <input
            type="date"
            required
            value={asOf}
            onChange={(event) => {
              if (event.target.value) setAsOf(event.target.value);
            }}
          />
        </label>
        <label>
          {type === "SALE" ? "Customer" : "Supplier"}
          <select
            value={selectedParty}
            onChange={(event) => setParty(event.target.value)}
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
            onChange={(event) =>
              setCurrency(event.target.value as InvoiceCurrency)
            }
          >
            {(currencies.length ? currencies : ["INR"]).map((code) => (
              <option key={code}>{code}</option>
            ))}
          </select>
        </label>
        <label>
          Payment status
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="">All outstanding</option>
            <option value="unpaid">Unpaid</option>
            <option value="partial">Partially paid</option>
          </select>
        </label>
        <label>
          Ageing
          <select
            value={bucket}
            onChange={(event) => setBucket(event.target.value)}
          >
            <option value="">All ageing buckets</option>
            {ageingBuckets.map((label) => (
              <option key={label}>{label}</option>
            ))}
          </select>
        </label>
      </div>
      <button
        className="secondary financial-total"
        type="button"
        onClick={() => drillDown("")}
      >
        Outstanding {amount(total)} · {filtered.length} invoices
      </button>
      <div
        className="ageing-bars"
        aria-label="Outstanding balances by ageing bucket"
      >
        {ageingBuckets.map((label) => {
          const value = filtered
            .filter((row) => row.bucket === label)
            .reduce((sum, row) => sum + row.balance, 0n);
          return (
            <button
              key={label}
              type="button"
              className="secondary"
              aria-pressed={bucket === label}
              onClick={() => drillDown(bucket === label ? "" : label)}
            >
              <span>{label}</span>
              <strong>{amount(value)}</strong>
              <span className="ageing-track" aria-hidden="true">
                <span
                  style={{
                    width: total
                      ? Number((value * 1000n) / total) / 10 + "%"
                      : "0%",
                  }}
                />
              </span>
            </button>
          );
        })}
      </div>
      {partyBalances.size > 1 && (
        <details className="financial-controls">
          <summary>
            Balances by {type === "SALE" ? "customer" : "supplier"}
          </summary>
          <div className="financial-party-balances">
            {[...partyBalances.entries()]
              .sort(([, a], [, b]) =>
                a.balance > b.balance
                  ? -1
                  : a.balance < b.balance
                    ? 1
                    : a.name.localeCompare(b.name),
              )
              .map(([key, row]) => (
                <button
                  key={key}
                  className="secondary"
                  type="button"
                  onClick={() => {
                    setParty(key);
                    drillDown(bucket);
                  }}
                >
                  <span>
                    {row.name} · {row.count}{" "}
                    {row.count === 1 ? "invoice" : "invoices"}
                  </span>
                  <strong>{amount(row.balance)}</strong>
                </button>
              ))}
          </div>
        </details>
      )}
      <h3 id="ageing-invoices" tabIndex={-1}>
        {bucket || "Outstanding invoices"} · {visible.length} ·{" "}
        {amount(visibleTotal)}
      </h3>
      {visible.length ? (
        <div className="invoice-table-scroll">
          <table className="builder-table financial-table">
            <thead>
              <tr>
                {[
                  "Invoice",
                  "Party",
                  "Issued",
                  "Due",
                  "Ageing",
                  "Total",
                  "Paid",
                  "Outstanding",
                ].map((label) => (
                  <th key={label} scope="col">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr key={row.id}>
                  <td>
                    <LedgerLink href={invoiceDetailUrl(row.id)}>
                      {row.number}
                    </LedgerLink>
                  </td>
                  <td>{row.customer}</td>
                  <td>{invoiceDisplayDate(row.date)}</td>
                  <td>{row.dueDate ? invoiceDisplayDate(row.dueDate) : "–"}</td>
                  <td>{row.bucket}</td>
                  <td>{amount(row.total)}</td>
                  <td>{amount(row.paid)}</td>
                  <td>{amount(row.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>No outstanding invoices match these filters.</p>
      )}
    </section>
  );
}
