"use client";

import { useState } from "react";
import { LedgerLink } from "@/app/ledger-context";
import {
  invoiceDefaults,
  formatInvoiceAmount,
  invoiceDisplayDate,
} from "@/features/invoices/domain/invoice";
import {
  businessSignatureNotice,
  invoiceAmountInWords,
} from "@/features/invoices/domain/invoice-footer";
import { todayInIndia } from "@/lib/period";
import { documentName } from "@/lib/document-name";
import { invoiceDetailUrl } from "@/lib/views";
import { ReportActions, ReportComparison } from "../report-actions";
import { downloadReportCsv } from "../csv-export";
import type { ActivityRow } from "../activity/activity-data";
import { partyLedger } from "./party-ledger-data";

export function PartyLedgerReport({
  invoices,
  payments,
  businessName,
  start,
  end,
  direction,
  confirmation = false,
  signatureImage,
}: {
  invoices: ActivityRow[];
  payments: ActivityRow[];
  businessName: string;
  start: string;
  end: string;
  direction?: "SALE" | "PURCHASE";
  confirmation?: boolean;
  signatureImage?: string;
}) {
  const [type, setType] = useState(direction ?? "SALE");
  const [party, setParty] = useState("");
  const [currency, setCurrency] = useState("");
  const [from, setFrom] = useState(start);
  const [through, setThrough] = useState(
    end < todayInIndia() ? end : todayInIndia(),
  );
  const available = invoices.filter(
    (row) => row.type === type && row.date <= through,
  );
  const parties = [
    ...new Map(available.map((row) => [row.partyKey, row.party])),
  ].sort((a, b) => a[1].localeCompare(b[1]));
  const selected = parties.find(([key]) => key === party);
  const currencies = [
    ...new Set(
      available
        .filter((row) => row.partyKey === selected?.[0])
        .map((row) => row.currency),
    ),
  ];
  const code =
    currencies.find((value) => value === currency) ?? currencies[0] ?? "INR";
  const scope = (row: ActivityRow) =>
    row.type === type &&
    row.partyKey === selected?.[0] &&
    row.currency === code;
  const valid = Boolean(selected && (confirmation || from <= through));
  const ledger = partyLedger(
    valid ? invoices.filter(scope) : [],
    valid ? payments.filter(scope) : [],
    confirmation ? through : from,
    through,
  );
  const format = { ...invoiceDefaults, currency: code };
  const money = (value: bigint) => formatInvoiceAmount(value, format);
  const balance = (value: bigint) =>
    value < 0n
      ? money(-value) + " Cr."
      : value > 0n
        ? money(value) + " Dr."
        : money(0n);
  const title = confirmation
    ? "Balance confirmation"
    : type === "SALE"
      ? "Customer general ledger"
      : "Supplier general ledger";
  const filename = documentName(
    businessName,
    confirmation ? "BALANCE-CONFIRMATION" : direction ? "LEDGER" : "STATEMENT",
    confirmation ? through : from,
    through,
    selected?.[1],
  );
  const id = "party-ledger-report";
  const dateLabel = invoiceDisplayDate(through);
  const period = invoiceDisplayDate(from) + " to " + dateLabel;
  const confirmationAmount =
    ledger.balance < 0n ? -ledger.balance : ledger.balance;
  const confirmationLabel =
    ledger.balance > 0n
      ? "Amount owed to " + businessName
      : ledger.balance < 0n
        ? "Amount owed to " + selected?.[1]
        : "No outstanding balance";
  const heading = [
    "Date",
    "Narration",
    "Document",
    "Book",
    "Debit",
    "Credit",
    "Balance",
  ];
  const narration = (payment: boolean) =>
    payment
      ? type === "SALE"
        ? "Payment received"
        : "Payment made"
      : type === "SALE"
        ? "Sales invoice"
        : "Purchase invoice";
  const csv = () =>
    downloadReportCsv(filename + ".csv", [
      [title, businessName, selected?.[1] ?? "", code, period],
      heading,
      [
        from,
        "Opening from recorded transactions",
        "",
        "",
        "",
        "",
        balance(ledger.opening),
      ],
      ...ledger.rows.map((row) => [
        row.date,
        narration(row.payment),
        row.reference || row.invoices.map(({ number }) => number).join(", "),
        row.payment
          ? type === "SALE"
            ? "Receipt"
            : "Payment"
          : type === "SALE"
            ? "Sale"
            : "Purchase",
        money(row.debit),
        money(row.credit),
        balance(row.balance),
      ]),
      [
        through,
        "Closing balance",
        "",
        "",
        money(ledger.debitTotal),
        money(ledger.creditTotal),
        balance(ledger.balance),
      ],
    ]);
  return (
    <section className="panel stack financial-report" id={id}>
      <div className="section-heading">
        <h2>{title}</h2>
        {valid && (
          <ReportActions
            id={id}
            featureKey={
              confirmation
                ? "reports.balance_confirmation"
                : !direction
                  ? "reports.statement"
                  : direction === "SALE"
                    ? "reports.customer_ledger"
                    : "reports.supplier_ledger"
            }
            title={title}
            filename={filename}
            onDownloadCsv={confirmation ? undefined : csv}
            summary={
              confirmation
                ? [
                    businessName,
                    "To " + selected?.[1],
                    "Balance as of " + dateLabel,
                    confirmationLabel + ": " + money(confirmationAmount),
                    "Please confirm this balance or let us know if your records differ.",
                  ]
                : [
                    businessName,
                    selected?.[1] ?? "",
                    period,
                    "Opening: " + balance(ledger.opening),
                    "Closing balance: " + balance(ledger.balance),
                  ]
            }
          />
        )}
      </div>
      <div className="financial-filters financial-controls">
        {!direction && (
          <label>
            Party type
            <select
              value={type}
              onChange={(event) => {
                setType(event.target.value === "SALE" ? "SALE" : "PURCHASE");
                setParty("");
              }}
            >
              <option value="SALE">Customer</option>
              <option value="PURCHASE">Supplier</option>
            </select>
          </label>
        )}
        <label>
          {type === "SALE" ? "Customer" : "Supplier"}
          <select
            value={selected?.[0] ?? ""}
            onChange={(event) => setParty(event.target.value)}
          >
            <option value="">Select a party</option>
            {parties.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {!confirmation && (
          <label>
            From
            <input
              type="date"
              value={from}
              max={through}
              onChange={(event) => {
                if (event.target.value) setFrom(event.target.value);
              }}
            />
          </label>
        )}
        <label>
          As of
          <input
            type="date"
            value={through}
            min={confirmation ? undefined : from}
            onChange={(event) => {
              if (event.target.value) setThrough(event.target.value);
            }}
          />
        </label>
        {currencies.length > 1 && (
          <label>
            Currency
            <select
              value={code}
              onChange={(event) => setCurrency(event.target.value)}
            >
              {currencies.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      {valid ? (
        confirmation ? (
          <article
            className="tax-card balance-confirmation-document"
            aria-label="Balance confirmation document"
          >
            <dl className="balance-confirmation-parties">
              <div>
                <dt>Issued by</dt>
                <dd>{businessName}</dd>
              </div>
              <div>
                <dt>{type === "SALE" ? "Customer" : "Supplier"}</dt>
                <dd>{selected?.[1]}</dd>
              </div>
              <div>
                <dt>Balance as of</dt>
                <dd>{dateLabel}</dd>
              </div>
            </dl>
            <section className="balance-confirmation-amount">
              <h3>{confirmationLabel}</h3>
              <strong>{money(confirmationAmount)}</strong>
              <p>{invoiceAmountInWords(confirmationAmount, format)}</p>
            </section>
            <p>
              Please sign below to confirm this balance. If your records differ,
              please share the details with {businessName}.
            </p>
            <div className="balance-confirmation-signatures">
              <div>
                <div className="balance-confirmation-signature-space">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {signatureImage && (
                    <img
                      className="invoice-signature-image"
                      src={signatureImage}
                      alt="Authorised business signature"
                    />
                  )}
                </div>
                <strong>For {businessName}</strong>
                <span>Authorised signature</span>
                {signatureImage && (
                  <small className="business-signature-note">
                    {businessSignatureNotice}
                  </small>
                )}
              </div>
              <div>
                <div
                  className="balance-confirmation-signature-space"
                  aria-hidden="true"
                />
                <strong>For {selected?.[1]}</strong>
                <span>Confirmation signature and date</span>
              </div>
            </div>
          </article>
        ) : (
          <>
            <p>
              {businessName} · {selected?.[1]} · {period} · {code}
            </p>
            <p className="muted">
              Opening and closing balances reflect invoices and payments
              recorded in LekhaVahi through the selected dates.
            </p>
            <ReportComparison
              rows={[
                {
                  label: "Debits",
                  value: ledger.debitTotal,
                  formatted: money(ledger.debitTotal),
                },
                {
                  label: "Credits",
                  value: ledger.creditTotal,
                  formatted: money(ledger.creditTotal),
                },
              ]}
            />
            <div className="invoice-table-scroll">
              <table className="builder-table financial-table">
                <thead>
                  <tr>
                    {heading.map((label) => (
                      <th key={label}>{label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>{invoiceDisplayDate(from)}</td>
                    <td>Opening balance</td>
                    <td>–</td>
                    <td>–</td>
                    <td>–</td>
                    <td>–</td>
                    <td>{balance(ledger.opening)}</td>
                  </tr>
                  {ledger.rows.map((row) => (
                    <tr key={row.id}>
                      <td>{invoiceDisplayDate(row.date)}</td>
                      <td>{narration(row.payment)}</td>
                      <td>
                        {row.payment ? (
                          <>
                            {row.reference || "Receipt"}
                            {row.invoices.map((invoice) => (
                              <span
                                key={invoice.id}
                                className="report-document"
                              >
                                <LedgerLink href={invoiceDetailUrl(invoice.id)}>
                                  {invoice.number}
                                </LedgerLink>
                              </span>
                            ))}
                          </>
                        ) : (
                          <LedgerLink href={invoiceDetailUrl(row.id)}>
                            {row.reference}
                          </LedgerLink>
                        )}
                      </td>
                      <td>
                        {row.payment
                          ? type === "SALE"
                            ? "Receipt"
                            : "Payment"
                          : type === "SALE"
                            ? "Sale"
                            : "Purchase"}
                      </td>
                      <td>{row.debit ? money(row.debit) : "–"}</td>
                      <td>{row.credit ? money(row.credit) : "–"}</td>
                      <td>{balance(row.balance)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th colSpan={4}>Closing balance and period movement</th>
                    <td>{money(ledger.debitTotal)}</td>
                    <td>{money(ledger.creditTotal)}</td>
                    <td>{balance(ledger.balance)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </>
        )
      ) : (
        <p>
          {!confirmation && from > through
            ? "Choose an as-of date on or after the start date."
            : confirmation
              ? "Select a customer or supplier to prepare a balance confirmation."
              : "Select a party to view its recorded balance."}
        </p>
      )}
    </section>
  );
}
