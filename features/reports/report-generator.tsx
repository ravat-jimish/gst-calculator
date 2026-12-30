"use client";

import { useLedger } from "@/app/ledger-context";
import { permits } from "@/features/business-team/permissions";
import { useState, type ReactNode } from "react";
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
  return (
    <>
      <form
        className="panel stack financial-controls report-generator"
        onSubmit={(event) => {
          event.preventDefault();
          if (!selected || !mayGenerate) return;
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
        <div data-report-generator-preview key={revision}>
          <ReportExportContext.Provider value={true}>
            {render(active)}
          </ReportExportContext.Provider>
        </div>
      )}
    </>
  );
}
