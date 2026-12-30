"use client";

import { useExportPermission } from "@/features/business-team/use-export-permission";
import { createContext, useContext, useId, useRef, useState } from "react";
import { FileDown, Mail, Printer, X } from "lucide-react";
import { printFinancialReport } from "./print-financial-report";

export const ReportExportContext = createContext<
  ((id: string, filename: string) => void) | null
>(null);

export function ReportActions({
  id,
  title,
  summary,
  filename,
  featureKey,
  onDownloadPdf,
  onDownloadCsv,
  pdfPending,
}: {
  id: string;
  title: string;
  summary: string[];
  filename: string;
  featureKey?: string;
  onDownloadPdf?: () => void;
  onDownloadCsv?: () => void;
  pdfPending?: boolean;
}) {
  const { can: allowed, run: authorize, busy } = useExportPermission();
  const downloadCsv = useContext(ReportExportContext);
  const report = (
    {
      "ageing-report": title.startsWith("Receivables")
        ? "receivables"
        : "payables",
      "cash-activity-report": "cash_flow",
      "invoice-activity-report": "sales_purchases",
      "party-balances": "balances",
      "party-ledger-report": title.includes("confirmation")
        ? "balance_confirmation"
        : title.includes("Supplier")
          ? "supplier_ledger"
          : title.includes("Statement")
            ? "statement"
            : "customer_ledger",
      "inventory-margin-report": "inventory",
      "gst-period-report": "gst_period",
    } as Record<string, string>
  )[id];
  const prefix = featureKey ?? (report ? "reports." + report : "gst");
  const filing =
    id === "gst-preparation"
      ? title.toLowerCase().includes("3b")
        ? "gstr3b"
        : title.toLowerCase().includes("annual")
          ? "gstr9"
          : title.toLowerCase().includes("hsn")
            ? "hsn"
            : title.toLowerCase().includes("purchase")
              ? "purchase_register"
              : "gstr1"
      : null;
  const exportKey = (action: string) =>
    featureKey?.startsWith("gst.filing.")
      ? featureKey + "." + (action === "export_csv" ? action : "download")
      : report || featureKey
        ? prefix + "." + action
        : filing
          ? "gst.filing." +
            filing +
            "." +
            (action === "export_csv" ? action : "download")
          : action === "export_csv"
            ? "gst.register.export_csv"
            : "gst.summary.print";
  const generatorKey = (action: string) =>
    downloadCsv ? "reports.generator." + action : undefined;
  const can = (action: string) =>
    allowed(exportKey(action)) &&
    (!downloadCsv || allowed(generatorKey(action)!));
  const run = (action: string, perform: () => void | Promise<void>) =>
    authorize(exportKey(action), perform, 1, generatorKey(action));
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [recipient, setRecipient] = useState("");
  const [body, setBody] = useState("");

  function openEmail() {
    const [business, ...details] = summary;
    setRecipient("");
    setBody(
      [business, "", title, ...details, "", "Prepared in LekhaVahi"].join("\n"),
    );
    dialog.current?.showModal();
  }

  return (
    <div className="report-actions financial-controls">
      {can(onDownloadPdf ? "download" : "print") &&
        (onDownloadPdf ? (
          <button
            type="button"
            className="secondary button-with-icon"
            disabled={pdfPending || busy}
            onClick={() => void run("download", onDownloadPdf)}
          >
            <FileDown aria-hidden />{" "}
            {pdfPending ? "Preparing PDF…" : "Download PDF"}
          </button>
        ) : (
          <button
            type="button"
            className="secondary button-with-icon"
            disabled={busy}
            onClick={() =>
              void run("print", () => printFinancialReport(id, filename))
            }
          >
            <Printer aria-hidden /> Print / Save as PDF
          </button>
        ))}
      {!onDownloadPdf && !can("print") && report && can("download") && (
        <button
          type="button"
          className="secondary button-with-icon"
          disabled={busy}
          onClick={() =>
            void run("download", async () => {
              const { downloadFinancialReport } =
                await import("./download-financial-report");
              downloadFinancialReport(id, filename, title, summary);
            })
          }
        >
          <FileDown aria-hidden /> Download PDF
        </button>
      )}
      {can("export_csv") && (onDownloadCsv || downloadCsv) && (
        <button
          type="button"
          className="secondary button-with-icon"
          disabled={busy}
          onClick={() =>
            void run(
              "export_csv",
              onDownloadCsv ?? (() => downloadCsv?.(id, filename)),
            )
          }
        >
          <FileDown aria-hidden /> Download CSV
        </button>
      )}
      {can("email") && (
        <button
          type="button"
          className="secondary button-with-icon"
          disabled={busy}
          onClick={() => void run("email", openEmail)}
        >
          <Mail aria-hidden /> Email summary
        </button>
      )}
      <dialog
        ref={dialog}
        className="workspace-dialog report-email-dialog"
        aria-labelledby={titleId}
      >
        <div className="workspace-dialog-heading">
          <h2 id={titleId}>Email summary</h2>
          <button
            type="button"
            className="icon-button"
            aria-label="Close email draft"
            onClick={() => dialog.current?.close()}
          >
            <X aria-hidden />
          </button>
        </div>
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            dialog.current?.close();
            window.location.href =
              "mailto:" +
              encodeURIComponent(recipient.trim()) +
              "?subject=" +
              encodeURIComponent(title + " | " + (summary[0] || "LekhaVahi")) +
              "&body=" +
              encodeURIComponent(body);
          }}
        >
          <label>
            To{" "}
            <input
              type="email"
              autoComplete="email"
              value={recipient}
              onChange={(event) => setRecipient(event.target.value)}
            />
          </label>
          <label>
            Message
            <textarea
              rows={8}
              value={body}
              onChange={(event) => setBody(event.target.value)}
            />
          </label>
          <p className="muted">
            To include the full report, save it as a PDF and attach it in your
            email app.
          </p>
          <div className="report-actions">
            <button type="submit" className="button-with-icon">
              <Mail aria-hidden /> Open email app
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}

export function ReportComparison({
  rows,
}: {
  rows: { label: string; value: bigint; formatted: string }[];
}) {
  const highest = rows.reduce(
    (max, row) => (row.value > max ? row.value : max),
    0n,
  );
  return (
    <div className="report-comparison" aria-label="Totals comparison">
      {rows.map((row, index) => (
        <div key={row.label}>
          <span>{row.label}</span>
          <span className="ageing-track" aria-hidden="true">
            <span
              className={index ? "activity-out" : undefined}
              style={{
                width: highest
                  ? Number((row.value * 1000n) / highest) / 10 + "%"
                  : "0%",
              }}
            />
          </span>
          <strong>{row.formatted}</strong>
        </div>
      ))}
    </div>
  );
}
