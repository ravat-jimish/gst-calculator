"use client";

import { permits } from "@/features/business-team/permissions";
import { useLedger } from "@/app/ledger-context";
import { useMemo, useState } from "react";
import { ClipboardCheck } from "lucide-react";
import { useToast } from "@/app/toast";
import { invoiceDisplayDate } from "@/features/invoices/domain/invoice";
import type { InvoiceRecord } from "@/features/invoices/domain/invoice-record";
import { ReportActions } from "@/features/reports/report-actions";
import { downloadReportCsv } from "@/features/reports/csv-export";
import type { emptyTax } from "@/lib/gst";
import type { PeriodKind } from "@/lib/period";
import { documentName, lastDayOfPeriod } from "@/lib/document-name";
import type { GstBookEntry } from "../gst-register";
import {
  buildFilingDocument,
  filingLabels,
  filingFeatures,
  type FilingKey,
} from "./filing-documents";

export function GstFilingWorkspace({
  businessName,
  gstin,
  start,
  end,
  period,
  periodLabel,
  entries,
  records,
  opening,
  payable,
  reviewOpen,
  onReview,
}: {
  businessName: string;
  gstin: string;
  start: string;
  end: string;
  period: PeriodKind;
  periodLabel: string;
  entries: GstBookEntry[];
  records: InvoiceRecord[];
  reviewOpen: boolean;
  onReview: () => void;
  opening: ReturnType<typeof emptyTax>;
  payable: ReturnType<typeof emptyTax>;
}) {
  const [selection, setSelection] = useState<FilingKey>("outward");
  const [pdfPending, setPdfPending] = useState(false);
  const toast = useToast();
  const ledger = useLedger();
  const access = ledger.workspaceSelection?.businessId
    ? ledger.access[ledger.workspaceSelection.businessId]
    : undefined;
  const can = (key: string) => !access || permits(access, key);
  const availableKeys = (Object.keys(filingFeatures) as FilingKey[]).filter(
    (key) =>
      can(filingFeatures[key] + ".view") &&
      (key !== "annual" || period === "yearly"),
  );
  const key = availableKeys.includes(selection)
    ? selection
    : (availableKeys[0] ?? "outward");
  const report = useMemo(
    () => buildFilingDocument(key, entries, records, { opening, payable }),
    [key, entries, records, opening, payable],
  );
  const lastDate = lastDayOfPeriod(end);
  const dateRange =
    invoiceDisplayDate(start) + " to " + invoiceDisplayDate(lastDate);
  const filename = documentName(businessName, report.title, start, lastDate);

  async function downloadPdf() {
    setPdfPending(true);
    try {
      const { buildFilingPdf } = await import("./filing-pdf");
      buildFilingPdf(report, [businessName, gstin, dateRange].join(" | ")).save(
        filename + ".pdf",
      );
    } catch {
      toast("Could not download the filing worksheet. Try again.", "error");
    } finally {
      setPdfPending(false);
    }
  }

  if (!availableKeys.length)
    return (
      <p className="panel">
        No filing worksheet is available for this period and role.
      </p>
    );
  return (
    <section className="panel stack financial-report" id="gst-preparation">
      <div className="section-heading">
        <h2>Return preparation</h2>
        <ReportActions
          id="gst-preparation"
          featureKey={filingFeatures[key]}
          title={report.title}
          filename={filename}
          summary={[businessName, gstin, dateRange, report.note]}
          onDownloadPdf={downloadPdf}
          pdfPending={pdfPending}
          onDownloadCsv={() =>
            downloadReportCsv(filename + ".csv", [
              [
                "Document",
                "Business",
                "GSTIN",
                "Period start",
                "Period end",
                "Currency",
                "Preparation notes",
              ],
              [
                report.title,
                businessName,
                gstin,
                start,
                lastDate,
                "INR",
                report.note,
              ],
              [],
              report.columns,
              ...report.rows,
            ])
          }
        />
      </div>
      <p className="report-context">
        {businessName} · {gstin} · {periodLabel} · {dateRange}
      </p>
      <div className="financial-filters financial-controls">
        <label>
          Filing document
          <select
            value={key}
            onChange={(event) => setSelection(event.target.value as FilingKey)}
          >
            {availableKeys.map((key) => (
              <option key={key} value={key}>
                {filingLabels[key]}
              </option>
            ))}
          </select>
        </label>
        {can("gst.review.view") && (
          <button
            type="button"
            className="secondary button-with-icon"
            aria-expanded={reviewOpen}
            onClick={onReview}
          >
            <ClipboardCheck aria-hidden />{" "}
            {reviewOpen ? "Hide invoice checks" : "Review invoice checks"}
          </button>
        )}
      </div>
      {period !== "yearly" && (
        <p className="muted">
          Choose Yearly in the GST Ledger period filter to prepare the GSTR-9
          worksheet.
        </p>
      )}
      <h3>{report.title}</h3>
      <p className="muted">{report.note} Amounts are in INR.</p>
      {report.rows.length ? (
        <div className="invoice-table-scroll">
          <table className="builder-table financial-table gst-filing-table">
            <thead>
              <tr>
                {report.columns.map((label) => (
                  <th key={label} scope="col">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report.rows.slice(0, 25).map((row, index) => (
                <tr key={index}>
                  {row.map((value, column) => (
                    <td
                      key={report.columns[column]}
                      className={
                        report.amountColumns.includes(column)
                          ? "gst-filing-amount"
                          : undefined
                      }
                    >
                      {value || "–"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>No entries for this period.</p>
      )}
      {report.rows.length > 25 && (
        <p className="muted">
          Showing the first 25 of {report.rows.length} rows. Downloads include
          every row.
        </p>
      )}
    </section>
  );
}
