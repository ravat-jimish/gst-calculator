"use client";

import { useState } from "react";
import { LedgerLink, useLedger } from "@/app/ledger-context";
import { useToast } from "@/app/toast";
import { rupees } from "@/lib/gst";
import { invoiceDetailUrl, viewUrl } from "@/lib/views";
import {
  invoiceDefaults,
  invoiceDisplayDate,
} from "@/features/invoices/domain/invoice";
import type { InvoiceRecord } from "@/features/invoices/domain/invoice-record";
import { saveInvoicePreferences } from "@/features/invoices/configuration/invoice-preference-actions";
import { ReportActions } from "@/features/reports/report-actions";

import { reviewData, issues, type Issue, type GstEntry } from "./review-data";

export function GstReview({
  records,
  entries,
  businessId,
  businessName,
  gstin,
  start,
  end,
  periodLabel,
  drill,
  clearDrill,
}: {
  records: readonly InvoiceRecord[];
  entries: GstEntry[];
  businessId: string;
  businessName: string;
  gstin: string;
  start: string;
  end: string;
  periodLabel: string;
  drill: "output" | "itc" | null;
  clearDrill: () => void;
}) {
  const [type, setType] = useState("");
  const [query, setQuery] = useState("");
  const [issue, setIssue] = useState<Issue | "all" | "queue">("queue");
  const { visible, flagged, matched } = reviewData(
    records,
    entries,
    businessId,
    start,
    end,
    type,
    query,
    issue,
    drill,
  );
  return (
    <section
      className="panel stack financial-report"
      id="gst-review"
      tabIndex={-1}
    >
      <div className="section-heading">
        <h2>GST review queue</h2>
        <ReportActions
          featureKey="gst.review"
          filters={{ type, query, issue, drill: drill ?? "" }}
          title="GST review queue"
          summary={[
            businessName,
            gstin,
            periodLabel,
            visible.length + " invoices in the selected view",
            flagged.length + " flagged invoices",
          ]}
        />
      </div>
      <p>
        {businessName} · {gstin} · {periodLabel}
      </p>
      <p className="muted">
        Review flags before filing. Unclaimed ITC may be intentional.
      </p>
      {drill && (
        <div className="section-heading">
          <p>
            {drill === "output"
              ? "Invoices contributing to sales GST"
              : "Invoices contributing to purchase ITC"}
          </p>
          <button
            type="button"
            className="secondary financial-controls"
            onClick={clearDrill}
          >
            Back to review queue
          </button>
        </div>
      )}
      <div
        className="financial-filters financial-controls"
        hidden={Boolean(drill)}
      >
        <label>
          Invoice type
          <select
            value={type}
            onChange={(event) => setType(event.target.value)}
          >
            <option value="">Sales and purchases</option>
            <option value="SALE">Sales</option>
            <option value="PURCHASE">Purchases</option>
          </select>
        </label>
        <label>
          Review reason
          <select
            value={issue}
            onChange={(event) => setIssue(event.target.value as typeof issue)}
          >
            <option value="queue">All flagged invoices</option>
            <option value="all">All GST invoices</option>
            {(Object.keys(issues) as Issue[]).map((key) => (
              <option key={key} value={key}>
                {issues[key]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Search invoices
          <input
            type="search"
            placeholder="Number, party, or GSTIN"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      </div>
      <div
        className="financial-filters financial-controls"
        hidden={Boolean(drill)}
      >
        <button
          type="button"
          className="secondary"
          aria-pressed={issue === "queue"}
          onClick={() => setIssue("queue")}
        >
          {flagged.length} flagged invoices
        </button>
        <button
          type="button"
          className="secondary"
          aria-pressed={issue === "all"}
          onClick={() => setIssue("all")}
        >
          {matched.length} GST invoices
        </button>
      </div>
      <h3>
        {visible.length} invoices ·{" "}
        {drill
          ? "Contributing invoices"
          : issue === "all"
            ? "All GST invoices"
            : issue === "queue"
              ? "All flagged invoices"
              : issues[issue]}
      </h3>
      {visible.length ? (
        <div className="invoice-table-scroll">
          <table className="builder-table financial-table">
            <thead>
              <tr>
                {[
                  "Invoice",
                  "Type",
                  "Date",
                  "Party",
                  "GST recorded",
                  "Review",
                ].map((label) => (
                  <th key={label} scope="col">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map(({ record: { id, draft }, flags, gst }) => (
                <tr key={id}>
                  <td>
                    <LedgerLink href={invoiceDetailUrl(id)}>
                      {draft.number}
                    </LedgerLink>
                  </td>
                  <td>{draft.type === "SALE" ? "Sale" : "Purchase"}</td>
                  <td>{invoiceDisplayDate(draft.date)}</td>
                  <td>{draft.client.name || "–"}</td>
                  <td>{gst === undefined ? "–" : rupees(gst)}</td>
                  <td>
                    {flags.length
                      ? flags.map((key) => issues[key]).join(" · ")
                      : "No flags"}
                  </td>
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

export function GstReportingSettings({
  businessId,
  gstin,
  onApply,
}: {
  businessId: string;
  gstin: string;
  onApply: (value: "monthly" | "quarterly") => void;
}) {
  const ledger = useLedger();
  const preferences = ledger.invoicePreferences[businessId] ?? invoiceDefaults;
  const [frequency, setFrequency] = useState(
    preferences.gstReportingPeriod ?? "monthly",
  );
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  return (
    <details className="panel gst-reporting-settings">
      <summary>GST report settings</summary>
      <p>
        Registration {gstin}. Use Opening credit to enter the opening credit for
        the selected period.
      </p>
      <form
        className="financial-filters"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          try {
            const saved = await saveInvoicePreferences(businessId, "gst", {
              ...preferences,
              gstReportingPeriod: frequency,
            });
            if (typeof saved === "string") {
              toast(saved, "error");
              return;
            }
            ledger.commit({
              kind: "invoice-preferences",
              businessId,
              value: saved,
            });
            onApply(frequency);
            toast("GST report settings saved.");
          } catch {
            toast("Could not save GST report settings.", "error");
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          Preferred period
          <select
            value={frequency}
            onChange={(event) =>
              setFrequency(
                event.target.value === "quarterly" ? "quarterly" : "monthly",
              )
            }
          >
            <option value="monthly">Monthly</option>
            <option value="quarterly">Quarterly</option>
          </select>
        </label>
        <button type="submit" disabled={busy}>
          Save and apply
        </button>
        <LedgerLink
          className="home-link secondary"
          href={viewUrl("settings", "", "", "business")}
        >
          Business registrations
        </LedgerLink>
      </form>
    </details>
  );
}
