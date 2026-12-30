"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Download, FileDown, Upload } from "lucide-react";
import { LedgerLink, useLedger } from "@/app/ledger-context";
import { ListSearch } from "@/app/list-controls";
import { useExportPermission } from "@/features/business-team/use-export-permission";
import { permits } from "@/features/business-team/permissions";
import { useToast } from "@/app/toast";
import { invoiceDisplayDate } from "@/features/invoices/domain/invoice";
import { downloadReportCsv } from "@/features/reports/csv-export";
import { documentName, lastDayOfPeriod } from "@/lib/document-name";
import { rupees } from "@/lib/gst";
import { reportingPeriod } from "@/lib/period";
import { invoiceDetailUrl } from "@/lib/views";
import { loadGstr2b, saveGstr2b } from "./actions";
import {
  amountLabels,
  bookPurchases,
  reconcileGstr2b,
  reconciliationLabels,
  type ReconciliationRow,
  type ReconciliationStatus,
} from "./reconcile";
import {
  gstr2bAmounts,
  validGstr2bPeriod,
  type Gstr2bInvoice,
  type SavedGstr2b,
} from "./statement";

type Business = { id: string; name: string; gstin: string };
const pageSize = 25;
const comparisonNote =
  "Compare regular B2B purchase invoices in your books with your GST portal statement.";
const statuses = Object.keys(reconciliationLabels) as ReconciliationStatus[];
const portalItcLabels = {
  available: "Available",
  unavailable: "Unavailable",
  unknown: "Unspecified",
};
const amountHeads = gstr2bAmounts.slice(1);

function totalTax(invoice?: Pick<Gstr2bInvoice, "amounts">) {
  return invoice
    ? rupees(
        amountHeads.reduce(
          (sum, head) => sum + BigInt(invoice.amounts[head]),
          0n,
        ),
      )
    : "–";
}

function statusText(row: ReconciliationRow) {
  return [reconciliationLabels[row.status], ...row.notes].join(" · ");
}

export function Gstr2bWorkspace({
  business,
  defaultPeriod,
}: {
  business: Business;
  defaultPeriod: string;
}) {
  const [value, setValue] = useState(defaultPeriod);
  return (
    <section className="panel stack gstr2b-workspace">
      <div className="section-heading">
        <div>
          <h2>GSTR-2B reconciliation</h2>
          <p className="report-context">
            {business.name} · {business.gstin || "GSTIN needed"}
          </p>
        </div>
        <label>
          Statement month
          <input
            type="month"
            value={value}
            min="2000-01"
            max="2099-12"
            onChange={(event) => setValue(event.target.value)}
          />
        </label>
      </div>
      <p className="muted">{comparisonNote}</p>
      {validGstr2bPeriod(value) ? (
        <StatementMonth
          key={business.id + ":" + business.gstin + ":" + value}
          business={business}
          period={value}
        />
      ) : (
        <p>Select a statement month.</p>
      )}
    </section>
  );
}

function StatementMonth({
  business,
  period,
}: {
  business: Business;
  period: string;
}) {
  const access = useLedger().access[business.id];
  const [snapshot, setSnapshot] = useState<SavedGstr2b | null>(null);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [reload, setReload] = useState(0);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  useEffect(() => {
    let active = true;
    loadGstr2b(business.id, period)
      .then((result) => {
        if (!active) return;
        if ("error" in result) {
          setError(result.error);
          setLoadState("error");
        } else {
          setSnapshot(result.snapshot);
          setLoadState("ready");
        }
      })
      .catch(() => {
        if (!active) return;
        setError("Could not load the statement.");
        setLoadState("error");
      });
    return () => {
      active = false;
    };
  }, [business.id, period, reload]);

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = new FormData(form);
    setPending(true);
    setError("");
    try {
      const result = await saveGstr2b(
        business.id,
        period,
        snapshot?.digest ?? null,
        file,
      );
      if ("error" in result) setError(result.error);
      else {
        setSnapshot(result.snapshot);
        form.reset();
      }
    } catch {
      setError("Could not save the statement. Try again.");
    } finally {
      setPending(false);
    }
  }

  if (loadState === "loading") return <p role="status">Loading statement…</p>;
  if (loadState === "error")
    return (
      <div>
        <p role="alert">{error}</p>
        <button
          className="secondary"
          type="button"
          onClick={() => {
            setLoadState("loading");
            setError("");
            setReload(reload + 1);
          }}
        >
          Retry
        </button>
      </div>
    );

  return (
    <>
      {permits(
        access,
        snapshot ? "gst.reconciliation.replace" : "gst.reconciliation.import",
      ) && (
        <form className="financial-filters gstr2b-upload" onSubmit={upload}>
          <label>
            GST portal JSON{" "}
            <input
              name="statement"
              type="file"
              accept=".json,application/json"
              required
              disabled={pending}
            />
          </label>
          <button type="submit" className="button-with-icon" disabled={pending}>
            <Upload aria-hidden />
            {pending
              ? "Importing…"
              : snapshot
                ? "Replace statement"
                : "Import statement"}
          </button>
          {error && (
            <button
              type="button"
              className="secondary"
              disabled={pending}
              onClick={() => {
                setLoadState("loading");
                setError("");
                setReload(reload + 1);
              }}
            >
              Reload statement
            </button>
          )}
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      {snapshot ? (
        <Results business={business} snapshot={snapshot} />
      ) : (
        <p>
          No statement imported for {reportingPeriod(period, "monthly").label}.
          Download the JSON with document details from the GST portal.
        </p>
      )}
    </>
  );
}

function Results({
  business,
  snapshot,
}: {
  business: Business;
  snapshot: SavedGstr2b;
}) {
  const { entries, invoices } = useLedger();
  const exporter = useExportPermission(business.id);
  const businessEntries = entries.get(business.id);
  const [status, setStatus] = useState<ReconciliationStatus | "all">("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [pdfPending, setPdfPending] = useState(false);
  const toast = useToast();
  const { statement } = snapshot;
  const rows = useMemo(
    () =>
      reconcileGstr2b(
        statement,
        bookPurchases(
          business.id,
          [...invoices.values()],
          businessEntries?.values() ?? [],
        ),
      ),
    [statement, business.id, businessEntries, invoices],
  );
  const totals = {
    matched: 0,
    difference: 0,
    portalOnly: 0,
    booksOnly: 0,
    review: 0,
  };
  const query = search.trim().toLowerCase();
  const filtered = rows.filter((row) => {
    totals[row.status]++;
    return (
      (status === "all" || row.status === status) &&
      (!query ||
        [row.book, row.portal].some(
          (invoice) =>
            invoice &&
            [invoice.number, invoice.supplier, invoice.gstin].some((value) =>
              value.toLowerCase().includes(query),
            ),
        ))
    );
  });
  const month = reportingPeriod(statement.period, "monthly");
  const start = month.start.toISOString().slice(0, 10);
  const dateEnd = lastDayOfPeriod(month.end.toISOString().slice(0, 10));
  const filename = documentName(
    business.name,
    "GSTR-2B-RECONCILIATION",
    start,
    dateEnd,
  );
  const otherTables = statement.otherTables.length
    ? "Review these statement tables separately: " +
      statement.otherTables.join(", ") +
      "."
    : "";
  const note = [
    "Regular B2B invoices. Books-only counts cover the selected month.",
    otherTables,
  ]
    .filter(Boolean)
    .join(" ");
  const columns = [
    "Supplier",
    "GSTIN",
    "Invoice",
    "Books date",
    "Portal date",
    "Books GST",
    "Portal GST",
    "Portal ITC",
    "Result",
  ];
  const maxPage = Math.max(0, Math.ceil(filtered.length / pageSize) - 1);
  const currentPage = Math.min(page, maxPage);
  const visible = filtered.slice(
    currentPage * pageSize,
    (currentPage + 1) * pageSize,
  );
  const resultContext =
    status === "all" ? "All results" : reconciliationLabels[status];

  function flatRow(row: ReconciliationRow) {
    const invoice = row.book ?? row.portal!;
    return [
      invoice.supplier || row.portal?.supplier || "",
      invoice.gstin,
      invoice.number,
      row.book?.date ?? "",
      row.portal?.date ?? "",
      totalTax(row.book).replace(/^₹/, ""),
      totalTax(row.portal).replace(/^₹/, ""),
      row.portal
        ? [portalItcLabels[row.portal.itc], row.portal.reason]
            .filter(Boolean)
            .join(" / ")
        : "",
      statusText(row).replaceAll(" · ", " / "),
    ];
  }

  function csv() {
    downloadReportCsv(filename + ".csv", [
      ["Business", "GSTIN", "Statement month", "Results", "Notes"],
      [business.name, business.gstin, month.label, resultContext, note],
      [],
      [
        ...columns,
        ...gstr2bAmounts.flatMap((head) => [
          "Books " + amountLabels[head],
          "Portal " + amountLabels[head],
        ]),
        "Books ITC flag",
      ],
      ...filtered.map((row) => [
        ...flatRow(row),
        ...gstr2bAmounts.flatMap((head) =>
          [row.book, row.portal].map((invoice) =>
            invoice
              ? rupees(BigInt(invoice.amounts[head])).replace(/^₹/, "")
              : "",
          ),
        ),
        row.book
          ? row.book.claimCredit
            ? "Marked for claim"
            : "Not marked for claim"
          : "",
      ]),
    ]);
  }

  async function pdf() {
    setPdfPending(true);
    try {
      const { buildFilingPdf } = await import("../filing/filing-pdf");
      buildFilingPdf(
        {
          title: "GSTR-2B reconciliation",
          note,
          columns,
          rows: filtered.map(flatRow),
          amountColumns: [5, 6],
        },
        [business.name, business.gstin, month.label, resultContext].join(" | "),
        "Reconciliation report",
      ).save(filename + ".pdf");
    } catch {
      toast("Could not download the reconciliation PDF.", "error");
    } finally {
      setPdfPending(false);
    }
  }

  return (
    <>
      <div className="section-heading gstr2b-results-heading">
        <div>
          <h3>{month.label} results</h3>
          <p className="report-context" role="status">
            {statement.invoices.length} B2B invoices imported ·{" "}
            {snapshot.fileName}
          </p>
        </div>
        <div className="gstr2b-actions">
          {exporter.can("gst.reconciliation.export_csv") && (
            <button
              type="button"
              className="secondary button-with-icon"
              disabled={exporter.busy}
              onClick={() =>
                void exporter.run("gst.reconciliation.export_csv", csv)
              }
            >
              <FileDown aria-hidden /> Download CSV
            </button>
          )}
          {exporter.can("gst.reconciliation.download") && (
            <button
              type="button"
              className="secondary button-with-icon"
              onClick={() =>
                void exporter.run("gst.reconciliation.download", pdf)
              }
              disabled={pdfPending || exporter.busy}
            >
              <Download aria-hidden />{" "}
              {pdfPending ? "Preparing PDF…" : "Download PDF"}
            </button>
          )}
        </div>
      </div>
      {otherTables && <p className="gstr2b-notice">{otherTables}</p>}
      <p className="muted">
        Books-only results cover the selected month. Earlier purchases can match
        invoices reported late.
      </p>
      <div
        className="gstr2b-counts"
        role="group"
        aria-label="Filter reconciliation results"
      >
        {(["all", ...statuses] as const).map((key) => (
          <button
            type="button"
            key={key}
            className="secondary"
            aria-pressed={status === key}
            onClick={() => {
              setPage(0);
              setStatus(key);
            }}
          >
            <span>
              {key === "all" ? "All results" : reconciliationLabels[key]}
            </span>
            <strong>{key === "all" ? rows.length : totals[key]}</strong>
          </button>
        ))}
      </div>
      <ListSearch
        label="Search reconciliation"
        placeholder="Search invoice, supplier or GSTIN"
        value={search}
        onChange={(value) => {
          setSearch(value);
          setPage(0);
        }}
      />
      {visible.length ? (
        <div
          className="invoice-table-scroll"
          tabIndex={0}
          role="region"
          aria-label="Reconciliation results table"
        >
          <table className="builder-table financial-table gstr2b-table">
            <thead>
              <tr>
                {[
                  "Supplier / invoice",
                  "Books GST",
                  "GSTR-2B GST",
                  "Portal ITC",
                  "Result",
                ].map((label) => (
                  <th key={label} scope="col">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => {
                const invoice = row.book ?? row.portal!;
                return (
                  <tr key={row.id}>
                    <td>
                      <strong>
                        {invoice.supplier || row.portal?.supplier || "Supplier"}
                      </strong>
                      <div className="muted">
                        {invoice.gstin || "GSTIN missing"}
                      </div>
                      <div>
                        {row.book?.recordId ? (
                          <LedgerLink
                            href={invoiceDetailUrl(row.book.recordId)}
                          >
                            {invoice.number}
                          </LedgerLink>
                        ) : (
                          invoice.number
                        )}
                        {" · "}
                        {invoiceDisplayDate(invoice.date)}
                      </div>
                    </td>
                    <td>{totalTax(row.book)}</td>
                    <td>{totalTax(row.portal)}</td>
                    <td>
                      {row.portal ? portalItcLabels[row.portal.itc] : "–"}
                      {row.portal?.reason && (
                        <div className="muted">{row.portal.reason}</div>
                      )}
                    </td>
                    <td>
                      <strong>{reconciliationLabels[row.status]}</strong>
                      {row.notes.length > 0 && (
                        <div>{row.notes.join(" · ")}</div>
                      )}
                      <details>
                        <summary>Compare values</summary>
                        <div className="gstr2b-compare">
                          <b>Field</b>
                          <b>Books</b>
                          <b>Portal</b>
                          <span>Date</span>
                          <span>{row.book?.date || "–"}</span>
                          <span>{row.portal?.date || "–"}</span>
                          {gstr2bAmounts.map((head) => (
                            <div className="gstr2b-comparison-row" key={head}>
                              <span>{amountLabels[head]}</span>
                              <span>
                                {row.book
                                  ? rupees(BigInt(row.book.amounts[head]))
                                  : "–"}
                              </span>
                              <span>
                                {row.portal
                                  ? rupees(BigInt(row.portal.amounts[head]))
                                  : "–"}
                              </span>
                            </div>
                          ))}
                          <span>Invoice total</span>
                          <span>
                            {row.book
                              ? rupees(
                                  gstr2bAmounts.reduce(
                                    (sum, head) =>
                                      sum + BigInt(row.book!.amounts[head]),
                                    0n,
                                  ),
                                )
                              : "–"}
                          </span>
                          <span>
                            {row.portal?.total != null
                              ? rupees(BigInt(row.portal.total))
                              : "–"}
                          </span>
                        </div>
                        {row.book && (
                          <p className="muted">
                            {row.book.claimCredit
                              ? "Books ITC marked for claim"
                              : "Books ITC not marked for claim"}
                          </p>
                        )}
                      </details>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p>No results for this selection.</p>
      )}
      {filtered.length > pageSize && (
        <div className="gstr2b-actions" aria-label="Results pages">
          <button
            className="secondary"
            type="button"
            disabled={currentPage === 0}
            onClick={() => setPage(currentPage - 1)}
          >
            Previous
          </button>
          <span>
            Page {currentPage + 1} of {maxPage + 1}
          </span>
          <button
            className="secondary"
            type="button"
            disabled={currentPage === maxPage}
            onClick={() => setPage(currentPage + 1)}
          >
            Next
          </button>
        </div>
      )}
    </>
  );
}
