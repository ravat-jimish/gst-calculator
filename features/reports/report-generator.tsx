"use client";

import { useLedger } from "@/app/ledger-context";
import { permits } from "@/features/business-team/permissions";
import { useRef, useState, type ReactNode } from "react";
import { downloadReportCsv } from "./csv-export";
import { ReportExportContext } from "./report-actions";

export type ReportOption<Key extends string> = { key: Key; title: string };

export function ReportGenerator<Key extends string>({
  options,
  render,
  businessName,
}: {
  options: { title: string; reports: ReportOption<Key>[] }[];
  render: (key: Key) => ReactNode;
  businessName: string;
}) {
  const ledger = useLedger();
  const access = ledger.workspaceSelection?.businessId
    ? ledger.access[ledger.workspaceSelection.businessId]
    : undefined;
  const mayGenerate = permits(access, "reports.generator.generate");
  const [selected, setSelected] = useState<Key | "">("");
  const [active, setActive] = useState<Key | "">("");
  const [revision, setRevision] = useState(0);
  const [feedback, setFeedback] = useState("");
  const preview = useRef<HTMLDivElement>(null);
  function download(id: string, filename: string) {
    const report = document.getElementById(id);
    if (!report || !preview.current?.contains(report)) return;
    setFeedback("");
    const title = report.querySelector("h2")?.textContent?.trim() || "Report";
    const rows: string[][] = [[title], [businessName]];
    for (const context of report.querySelectorAll(":scope > p")) {
      if (context.textContent?.trim()) rows.push([context.textContent.trim()]);
    }
    for (const table of report.querySelectorAll("table")) {
      rows.push([]);
      for (const row of table.rows) {
        if (row.closest(".financial-controls")) continue;
        rows.push(
          [...row.cells].map((cell) =>
            cell.innerText.trim().replace(/\n+/g, " "),
          ),
        );
      }
    }
    if (!report.querySelector("table")) {
      for (const group of report.querySelectorAll<HTMLElement>(
        ".tax-card, .metric, .report-comparison, .entry-list",
      )) {
        const lines = group.innerText
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean);
        if (lines.length) rows.push([], ...lines.map((line) => [line]));
      }
    }
    if (!report.querySelector("table") && rows.every((row) => row.length > 0)) {
      setFeedback(
        "Select the report filters to load records before downloading.",
      );
      return;
    }
    downloadReportCsv(filename + ".csv", rows);
  }

  return (
    <>
      <form
        className="panel stack financial-controls report-generator"
        onSubmit={(event) => {
          event.preventDefault();
          if (!selected || !mayGenerate) return;
          setFeedback("");
          setActive(selected);
          setRevision((value) => value + 1);
        }}
      >
        <div>
          <h2>Report Generator</h2>
          <p className="muted">
            Preview and export a report for {businessName}.
          </p>
        </div>
        <div className="financial-filters">
          <label>
            Report
            <select
              required
              value={selected}
              onChange={(event) => setSelected(event.target.value as Key)}
            >
              <option value="">Choose a report</option>
              {options.map((group) => (
                <optgroup key={group.title} label={group.title}>
                  {group.reports.map(({ key, title }) => (
                    <option key={key} value={key}>
                      {title}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <button type="submit" disabled={!selected || !mayGenerate}>
            Generate preview
          </button>
        </div>
      </form>
      {mayGenerate && active && (
        <div ref={preview} data-report-generator-preview key={revision}>
          {feedback && (
            <p role="status" className="financial-controls">
              {feedback}
            </p>
          )}
          <ReportExportContext.Provider value={download}>
            {render(active)}
          </ReportExportContext.Provider>
        </div>
      )}
    </>
  );
}
