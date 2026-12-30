"use client";

import { useExportPermission } from "@/features/business-team/use-export-permission";
import { createContext, useContext, useId, useRef, useState } from "react";
import { FileDown, Mail, Printer, X } from "lucide-react";
import type { Filters, FileAction } from "@/features/exports/contract";
import { reportingPeriod } from "@/lib/period";
import { useLedger } from "@/app/ledger-context";

export const ReportExportContext = createContext(false);

export function ReportActions({
  title,
  summary,
  featureKey,
  filters = {},
  csv = false,
}: {
  title: string;
  summary: string[];
  featureKey: string;
  filters?: Filters;
  csv?: boolean;
}) {
  const { can: allowed, run: authorize, file, busy } = useExportPermission();
  const generator = useContext(ReportExportContext);
  const selection = useLedger().workspaceSelection;
  const period = reportingPeriod(selection?.month, selection?.period);
  const filing = featureKey.startsWith("gst.filing.");
  const gst = featureKey.startsWith("gst.") && !filing;
  const exportKey = (action: string) =>
    gst
      ? action === "export_csv"
        ? "gst.register.export_csv"
        : "gst.summary.print"
      : featureKey + "." + action;
  const generatorKey = (action: string) =>
    generator ? "reports.generator." + action : undefined;
  const can = (action: string) =>
    allowed(exportKey(action)) &&
    (!generator || allowed(generatorKey(action)!));
  const download = (action: FileAction) =>
    file(
      featureKey,
      action,
      {
        month: period.startMonth,
        period: period.kind,
        ...filters,
      },
      generator,
    );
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
      {!filing && can("print") ? (
        <button
          type="button"
          className="secondary button-with-icon"
          disabled={busy}
          onClick={() => void download("print")}
        >
          <Printer aria-hidden /> Print / Save as PDF
        </button>
      ) : (
        !gst &&
        can("download") && (
          <button
            type="button"
            className="secondary button-with-icon"
            disabled={busy}
            onClick={() => void download("download")}
          >
            <FileDown aria-hidden /> {busy ? "Preparing PDF…" : "Download PDF"}
          </button>
        )
      )}
      {(csv || generator) && can("export_csv") && (
        <button
          type="button"
          className="secondary button-with-icon"
          disabled={busy}
          onClick={() => void download("export_csv")}
        >
          <FileDown aria-hidden /> Download CSV
        </button>
      )}
      {!gst && !filing && can("email") && (
        <button
          type="button"
          className="secondary button-with-icon"
          disabled={busy}
          onClick={() =>
            void authorize(exportKey("email"), openEmail, generatorKey("email"))
          }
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
