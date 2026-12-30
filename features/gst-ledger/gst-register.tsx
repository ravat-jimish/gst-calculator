"use client";

import { useMemo, useState } from "react";
import { permits } from "@/features/business-team/permissions";
import { useLedger } from "@/app/ledger-context";
import { LedgerLink } from "@/app/ledger-context";
import {
  invoiceDisplayDate,
  invoiceSupplyLabel,
} from "@/features/invoices/domain/invoice";
import type { InvoiceRecord } from "@/features/invoices/domain/invoice-record";
import { invoiceCustomerKey } from "@/features/payments/receivables";
import { downloadReportCsv } from "@/features/reports/csv-export";
import {
  ReportActions,
  ReportComparison,
} from "@/features/reports/report-actions";
import { emptyTax, heads, rupees, totalTax } from "@/lib/gst";
import { invoiceDetailUrl } from "@/lib/views";
import { documentName } from "@/lib/document-name";

export type GstBookEntry = {
  id: string;
  invoiceRecordId?: string;
  invoice: string;
  referenceName?: string | null;
  date: Date;
  type: "SALE" | "PURCHASE";
  taxablePaise: bigint;
  gstPaise: bigint;
  totalPaise: bigint;
  claimCredit: boolean;
  tax: ReturnType<typeof emptyTax>;
  rateBps: number;
  interstate: boolean;
};

const numeric = (amount: bigint) => amount.toString();
const tableHeaders = [
  "Date",
  "Invoice",
  "Party",
  "GSTIN",
  "Taxable",
  "CGST",
  "SGST / UTGST",
  "IGST",
  "GST",
  "Total",
  "Books status",
];

export function GstRegister({
  entries,
  records,
  businessName,
  gstin,
  period,
  start,
  lastDay,
  byParty,
  initial,
}: {
  entries: GstBookEntry[];
  records: InvoiceRecord[];
  businessName: string;
  gstin: string;
  period: string;
  start: string;
  lastDay: string;
  byParty?: boolean;
  initial?: "SALE" | "PURCHASE" | "itc";
}) {
  const ledger = useLedger();
  const access = ledger.workspaceSelection?.businessId
    ? ledger.access[ledger.workspaceSelection.businessId]
    : undefined;
  const canDirection = (type: "SALE" | "PURCHASE") =>
    !access ||
    permits(
      access,
      byParty
        ? "gst.parties.view"
        : type === "SALE"
          ? "gst.output.view"
          : "gst.input.view",
    );
  const initialDirection = initial === "itc" ? "PURCHASE" : (initial ?? "SALE");
  const [selectedDirection, setDirection] = useState<"SALE" | "PURCHASE">(
    initialDirection,
  );
  const direction = canDirection(selectedDirection)
    ? selectedDirection
    : selectedDirection === "SALE"
      ? "PURCHASE"
      : "SALE";
  const [search, setSearch] = useState("");
  const [source, setSource] = useState("");
  const [rate, setRate] = useState("");
  const [claim, setClaim] = useState(initial === "itc" ? "claimed" : "");
  const [party, setParty] = useState("");
  const indexed = useMemo(
    () => new Map(records.map((record) => [record.id, record])),
    [records],
  );
  const directional = entries
    .filter((entry) => entry.type === direction)
    .map((entry) => {
      const record = indexed.get(entry.invoiceRecordId ?? "");
      const client = record?.draft.client;
      const rates =
        record && !record.ledgerSource
          ? [...new Set(record.draft.lines.map((line) => Number(line.rate)))]
          : [entry.rateBps / 100];
      return {
        ...entry,
        party: client?.name || entry.referenceName || "Unspecified party",
        gstin: client?.gstin || "",
        partyKey: client
          ? invoiceCustomerKey(client, entry.id)
          : entry.referenceName?.trim().toUpperCase() || entry.id,
        source:
          !record || record.ledgerSource
            ? record?.ledgerSource?.hasPdf
              ? "upload"
              : "recorded"
            : "built",
        rates,
        place: invoiceSupplyLabel(record?.draft.placeOfSupply ?? ""),
        reverseCharge: Boolean(record?.draft.reverseCharge),
      };
    });
  const rates = [...new Set(directional.flatMap((row) => row.rates))].sort(
    (a, b) => a - b,
  );
  const term = search.trim().toLowerCase();
  const matched = directional.filter(
    (row) =>
      (!source || source === row.source) &&
      (!rate || row.rates.includes(Number(rate))) &&
      (!claim || (claim === "claimed") === row.claimCredit) &&
      (!term ||
        [row.invoice, row.party, row.gstin].some((value) =>
          value.toLowerCase().includes(term),
        )),
  );
  const visible = matched.filter((row) => !party || row.partyKey === party);
  const groups = new Map<
    string,
    {
      name: string;
      gstin: string;
      count: number;
      taxable: bigint;
      tax: ReturnType<typeof emptyTax>;
    }
  >();
  for (const row of matched) {
    const current = groups.get(row.partyKey) ?? {
      name: row.party,
      gstin: row.gstin,
      count: 0,
      taxable: 0n,
      tax: emptyTax(),
    };
    current.count++;
    current.taxable += row.taxablePaise;
    for (const head of heads) current.tax[head] += row.tax[head];
    groups.set(row.partyKey, current);
  }
  const total = visible.reduce(
    (sum, row) => ({
      taxable: sum.taxable + row.taxablePaise,
      gst: sum.gst + row.gstPaise,
    }),
    { taxable: 0n, gst: 0n },
  );
  const title = byParty
    ? "Party-wise GST"
    : direction === "SALE"
      ? "Output GST register"
      : "Input GST register";
  const purpose = byParty
    ? direction === "SALE"
      ? "GST-CUSTOMERS"
      : "GST-SUPPLIERS"
    : direction === "SALE"
      ? "GST-OUTPUT-REGISTER"
      : "GST-INPUT-REGISTER";
  const filename = documentName(
    businessName,
    purpose,
    start,
    lastDay,
    groups.get(party)?.name,
  );
  const id = byParty ? "gst-party-report" : "gst-transaction-register";
  const status = (row: (typeof visible)[number]) =>
    direction === "SALE"
      ? row.reverseCharge
        ? "Reverse charge"
        : "Recorded"
      : row.claimCredit
        ? "ITC recorded"
        : "ITC not recorded";
  return (
    <section className="panel stack financial-report" id={id}>
      <div className="section-heading">
        <h2>{title}</h2>
        <ReportActions
          id={id}
          title={title}
          filename={filename}
          onDownloadCsv={() =>
            downloadReportCsv(filename + ".csv", [
              [
                ...tableHeaders.slice(0, 4),
                "Taxable (paise)",
                "CGST (paise)",
                "SGST / UTGST (paise)",
                "IGST (paise)",
                "GST (paise)",
                "Total (paise)",
                "Books status",
                "Place of supply",
                "GST rates",
              ],
              ...visible.map((row) => [
                row.date.toISOString().slice(0, 10),
                row.invoice,
                row.party,
                row.gstin,
                numeric(row.taxablePaise),
                numeric(row.tax.cgst),
                numeric(row.tax.state),
                numeric(row.tax.igst),
                numeric(row.gstPaise),
                numeric(row.totalPaise),
                status(row),
                row.place,
                row.rates.join(", "),
              ]),
            ])
          }
          summary={[
            businessName,
            gstin,
            period,
            "Taxable: " + rupees(total.taxable),
            "GST: " + rupees(total.gst),
          ]}
        />
      </div>
      <p>
        {businessName} · {gstin} · {period} · Invoice date
      </p>
      <div className="financial-filters financial-controls">
        <label>
          {byParty ? "Party type" : "Register"}
          <select
            value={direction}
            onChange={(event) => {
              setDirection(
                event.target.value === "PURCHASE" ? "PURCHASE" : "SALE",
              );
              setRate("");
              setClaim("");
              setParty("");
            }}
          >
            {canDirection("SALE") && (
              <option value="SALE">
                {byParty ? "Customers" : "Output GST"}
              </option>
            )}
            {canDirection("PURCHASE") && (
              <option value="PURCHASE">
                {byParty ? "Suppliers" : "Input GST"}
              </option>
            )}
          </select>
        </label>
        <label>
          Search
          <input
            type="search"
            placeholder="Invoice, party or GSTIN"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setParty("");
            }}
          />
        </label>
        <label>
          Source
          <select
            value={source}
            onChange={(event) => {
              setSource(event.target.value);
              setParty("");
            }}
          >
            <option value="">All sources</option>
            <option value="built">Invoice builder</option>
            <option value="upload">Uploaded PDF</option>
            <option value="recorded">Recorded summary</option>
          </select>
        </label>
        <label>
          GST rate
          <select
            value={rate}
            onChange={(event) => {
              setRate(event.target.value);
              setParty("");
            }}
          >
            <option value="">All rates</option>
            {rates.map((value) => (
              <option value={value} key={value}>
                {value}%
              </option>
            ))}
          </select>
        </label>
        {direction === "PURCHASE" && (
          <label>
            ITC in books
            <select
              value={claim}
              onChange={(event) => {
                setClaim(event.target.value);
                setParty("");
              }}
            >
              <option value="">All purchases</option>
              <option value="claimed">ITC recorded</option>
              <option value="other">ITC not recorded</option>
            </select>
          </label>
        )}
      </div>
      <ReportComparison
        rows={[
          {
            label: "Taxable value",
            value: total.taxable,
            formatted: rupees(total.taxable),
          },
          {
            label: "GST recorded",
            value: total.gst,
            formatted: rupees(total.gst),
          },
        ]}
      />
      {byParty && groups.size > 0 && (
        <div className="invoice-table-scroll">
          <table className="builder-table financial-table">
            <thead>
              <tr>
                {[
                  "Party",
                  "GSTIN",
                  "Invoices",
                  "Taxable",
                  "CGST",
                  "SGST / UTGST",
                  "IGST",
                  "GST",
                ].map((label) => (
                  <th key={label}>{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...groups]
                .filter(([key]) => !party || party === key)
                .map(([key, row]) => (
                  <tr key={key}>
                    <td>
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => setParty(key)}
                      >
                        {row.name}
                      </button>
                    </td>
                    <td>{row.gstin || "–"}</td>
                    <td>{row.count}</td>
                    <td>{rupees(row.taxable)}</td>
                    <td>{rupees(row.tax.cgst)}</td>
                    <td>{rupees(row.tax.state)}</td>
                    <td>{rupees(row.tax.igst)}</td>
                    <td>{rupees(totalTax(row.tax))}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
      {party && (
        <button
          type="button"
          className="secondary financial-controls"
          onClick={() => setParty("")}
        >
          Show all parties
        </button>
      )}
      {rate && (
        <p className="muted">
          The rate filter selects matching invoices. Totals include all lines on
          those invoices.
        </p>
      )}
      <h3>{visible.length} invoices</h3>
      {visible.length ? (
        <div className="invoice-table-scroll">
          <table className="builder-table financial-table">
            <thead>
              <tr>
                {tableHeaders.map((label) => (
                  <th key={label}>{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr key={row.id}>
                  <td>
                    {invoiceDisplayDate(row.date.toISOString().slice(0, 10))}
                  </td>
                  <td>
                    {row.invoiceRecordId ? (
                      <LedgerLink href={invoiceDetailUrl(row.invoiceRecordId)}>
                        {row.invoice}
                      </LedgerLink>
                    ) : (
                      row.invoice
                    )}
                  </td>
                  <td>{row.party}</td>
                  <td>{row.gstin || "–"}</td>
                  <td>{rupees(row.taxablePaise)}</td>
                  <td>{rupees(row.tax.cgst)}</td>
                  <td>{rupees(row.tax.state)}</td>
                  <td>{rupees(row.tax.igst)}</td>
                  <td>{rupees(row.gstPaise)}</td>
                  <td>{rupees(row.totalPaise)}</td>
                  <td>{status(row)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>No invoices match these filters.</p>
      )}
    </section>
  );
}
