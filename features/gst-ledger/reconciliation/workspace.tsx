"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Download, FileDown, Upload } from "lucide-react";
import { LedgerLink, useLedger } from "@/app/ledger-context";
import { ListSearch } from "@/app/list-controls";
import { useExportPermission } from "@/features/business-team/use-export-permission";
import { permits } from "@/features/business-team/permissions";
import { invoiceDisplayDate } from "@/features/invoices/domain/invoice";
import { rupees } from "@/lib/gst";
import { reportingPeriod } from "@/lib/period";
import { invoiceDetailUrl } from "@/lib/views";
import { loadGstr2b, saveGstr2b } from "./actions";
import {
  amountLabels,
  bookPurchases,
  reconcileGstr2b,
  reconciliationLabels,
  type ReconciliationStatus,
} from "./reconcile";
import {
  gstr2bAmounts,
  validGstr2bPeriod,
  type SavedGstr2b,
} from "./statement";

type Business = { id: string; name: string; gstin: string };
const pageSize = 25;
const comparisonNote =
  "Compare regular B2B purchase invoices in your books with your GST portal statement.";
const statuses = Object.keys(reconciliationLabels) as ReconciliationStatus[];
import { filterResults, totalTax, portalItcLabels } from "./export-data";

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
  const { totals, filtered } = filterResults(rows, status, search);
  const month = reportingPeriod(statement.period, "monthly");
  const otherTables = statement.otherTables.length
    ? "Review these statement tables separately: " +
      statement.otherTables.join(", ") +
      "."
    : "";
  const maxPage = Math.max(0, Math.ceil(filtered.length / pageSize) - 1);
  const currentPage = Math.min(page, maxPage);
  const visible = filtered.slice(
    currentPage * pageSize,
    (currentPage + 1) * pageSize,
  );
  const filters = { period: statement.period, status, search };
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
                void exporter.file("gst.reconciliation", "export_csv", filters)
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
                void exporter.file("gst.reconciliation", "download", filters)
              }
              disabled={exporter.busy}
            >
              <Download aria-hidden />{" "}
              {exporter.busy ? "Preparing PDF…" : "Download PDF"}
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
