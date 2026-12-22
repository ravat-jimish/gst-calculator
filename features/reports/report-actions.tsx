"use client";

import { createContext, useContext, useId, useRef, useState } from "react";
import { FileDown, Mail, Printer, X } from "lucide-react";
import { printFinancialReport } from "./print-financial-report";

export const ReportExportContext = createContext<((id: string, filename: string) => void) | null>(null);

export function ReportActions({ id, title, summary, filename, onDownloadPdf, onDownloadCsv, pdfPending }: {
  id: string; title: string; summary: string[]; filename: string;
  onDownloadPdf?: () => void; onDownloadCsv?: () => void; pdfPending?: boolean;
}) {
  const downloadCsv = useContext(ReportExportContext);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [recipient, setRecipient] = useState("");
  const [body, setBody] = useState("");

  function openEmail() {
    const [business, ...details] = summary;
    setRecipient("");
    setBody([business, "", title, ...details, "", "Prepared in LekhaVahi"].join("\n"));
    dialog.current?.showModal();
  }

  return <div className="report-actions financial-controls">
    {onDownloadPdf ? <button type="button" className="secondary button-with-icon" disabled={pdfPending} onClick={onDownloadPdf}>
      <FileDown aria-hidden /> {pdfPending ? "Preparing PDF…" : "Download PDF"}
    </button> : <button type="button" className="secondary button-with-icon" onClick={() => printFinancialReport(id, filename)}>
      <Printer aria-hidden /> Print / Save as PDF
    </button>}
    {(onDownloadCsv || downloadCsv) && <button type="button" className="secondary button-with-icon" onClick={onDownloadCsv ?? (() => downloadCsv?.(id, filename))}>
      <FileDown aria-hidden /> Download CSV
    </button>}
    <button type="button" className="secondary button-with-icon" onClick={openEmail}><Mail aria-hidden /> Email summary</button>
    <dialog ref={dialog} className="workspace-dialog report-email-dialog" aria-labelledby={titleId}>
      <div className="workspace-dialog-heading">
        <h2 id={titleId}>Email summary</h2>
        <button type="button" className="icon-button" aria-label="Close email draft" onClick={() => dialog.current?.close()}><X aria-hidden /></button>
      </div>
      <form className="stack" onSubmit={(event) => {
        event.preventDefault();
        dialog.current?.close();
        window.location.href = "mailto:" + encodeURIComponent(recipient.trim()) + "?subject="
          + encodeURIComponent(title + " | " + (summary[0] || "LekhaVahi")) + "&body=" + encodeURIComponent(body);
      }}>
        <label>To <input type="email" autoComplete="email" value={recipient} onChange={(event) => setRecipient(event.target.value)} /></label>
        <label>Message<textarea rows={8} value={body} onChange={(event) => setBody(event.target.value)} /></label>
        <p className="muted">To include the full report, save it as a PDF and attach it in your email app.</p>
        <div className="report-actions"><button type="submit" className="button-with-icon"><Mail aria-hidden /> Open email app</button></div>
      </form>
    </dialog>
  </div>;
}

export function ReportComparison({ rows }: { rows: { label: string; value: bigint; formatted: string }[] }) {
  const highest = rows.reduce((max, row) => row.value > max ? row.value : max, 0n);
  return <div className="report-comparison" aria-label="Totals comparison">
    {rows.map((row, index) => <div key={row.label}>
      <span>{row.label}</span>
      <span className="ageing-track" aria-hidden="true"><span className={index ? "activity-out" : undefined}
        style={{ width: highest ? Number(row.value * 1000n / highest) / 10 + "%" : "0%" }} /></span>
      <strong>{row.formatted}</strong>
    </div>)}
  </div>;
}
